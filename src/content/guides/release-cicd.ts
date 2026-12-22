import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "release-cicd",
  "intro": "This guide teaches release engineering and CI/CD as a working system: how a commit becomes a running, trusted version in production and how you undo it when it is wrong. It covers deploy versus release, rolling, blue/green, canary and shadow strategies, graceful draining, feature flags and kill switches, expand/contract database migrations, pipeline design and flaky tests, semantic versioning and immutable artifacts, GitHub Actions hardening (pinning, script injection, OIDC to the cloud), reuse, caching, concurrency and environments, automated canary analysis, rollback triage, image signing and DORA metrics. Every concept ends in code that was run, and four labs make you lint a workflow, cut a release from commit history, run a canary controller and migrate a live table. It does not cover Jenkins, GitLab CI syntax, mobile app store releases or a full Kubernetes install; the sources point onward.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "mental-model",
      "title": "The mental model: deploy is not release, and every release needs a way back",
      "blocks": [
        {
          "type": "p",
          "text": "A release pipeline answers one question: how does a change that works on one developer's laptop become a change that thousands of users depend on, without anyone staying awake to watch it. Most new engineers picture a button that copies code to a server. In practice there are four separate events, and confusing them is the root of most bad release processes. **Build** turns a commit into an artifact. **Deploy** puts an artifact on production infrastructure. **Release** exposes the new behaviour to users. **Rollback or roll-forward** is how you leave a bad state. Each event can fail independently, and each can be made reversible by a different mechanism."
        },
        {
          "type": "p",
          "text": "The cheapest way to make a release safe is to make each event small and reversible. A deploy that exposes nothing (the code is shipped but a flag is off) can be done at 2pm on a Tuesday with no ceremony. A release that is only a configuration change can be reverted in seconds. A build that is promoted unchanged through environments gives you one thing to test instead of three. The rest of this guide is the machinery that makes those properties real: strategies that limit blast radius, flags that decouple deploy from release, migrations that never break the previous version, pipelines that are fast and trusted, credentials that do not leak, and measurements that tell you whether it is working."
        },
        {
          "type": "p",
          "text": "I would start any team on the same baseline: trunk-based development, one build per commit, the same artifact promoted by digest, a deploy you can reverse in minutes, and a rule that no change ships that the previous version cannot survive. Everything else is tuning. The DORA research (see sources) supports this: strong delivery performance correlates with small batches, fast feedback and automation, and it shows speed and stability moving together instead of trading off."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Artifact",
              "meaning": "The immutable output of a build, such as a container image identified by a content digest. It is built once and promoted unchanged."
            },
            {
              "term": "Deploy",
              "meaning": "Placing a specific artifact on production infrastructure. It says nothing about who can see the new behaviour."
            },
            {
              "term": "Release",
              "meaning": "Exposing new behaviour to users, for example by flipping a flag or shifting traffic weight."
            },
            {
              "term": "Blast radius",
              "meaning": "The share of users or systems harmed if the change is bad. Release strategies exist to shrink it."
            },
            {
              "term": "Rollback",
              "meaning": "Returning to the previous known-good artifact or configuration. Fast only if the previous version can still run against current data."
            },
            {
              "term": "Roll forward",
              "meaning": "Fixing the problem with a new change instead of reverting. Required when rollback is unsafe, for example after a destructive migration."
            },
            {
              "term": "Trunk-based development",
              "meaning": "Everyone integrates into one main branch at least daily using short-lived branches, with unfinished work hidden behind flags."
            },
            {
              "term": "Digest",
              "meaning": "A sha256 hash of an image manifest. It names exactly one set of bytes, unlike a tag, which can be moved."
            }
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The path from commit to user. Each stage is a place something can fail and a place you can stop; the notes on the right are the ways back.",
          "source": "commit -> build -> test -> artifact (digest) -> staging -> production\n                                                          |\n                                         deploy:  code is running\n                                         release: users see it\n\nrollback     = redeploy the previous digest\nkill switch  = flag off, no deploy needed (release layer)\nroll forward = a new commit through the same pipeline"
        },
        {
          "type": "p",
          "text": "Two questions drive the design of everything that follows. How much of the user population is exposed to an unproven change at any moment, and how long does it take to get back to a state you trust. Rolling, blue/green and canary answer the first with different cost profiles. Flags, rollback tooling and expand/contract migrations answer the second. Monitoring ties them together, because a strategy with no signal is just a slower way to break production."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Scope of this guide",
          "text": "The examples use GitHub Actions, Kubernetes and PostgreSQL because they are what most teams meet first. The ideas carry to GitLab CI, Jenkins, Nomad or ECS; the syntax does not, and the guide says where a detail is tool-specific."
        }
      ]
    },
    {
      "id": "flags-decouple",
      "title": "Feature flags: separating deploy from release",
      "blocks": [
        {
          "type": "p",
          "text": "A feature flag is a conditional in code whose value is decided at runtime by configuration instead of at build time. With one, the sequence changes from 'merge, deploy, hope' to 'merge, deploy dark, enable for staff, enable for one percent, enable for everyone'. No step after the first needs a new deploy, so the riskiest moment, exposing behaviour, becomes a configuration change that can be reversed in seconds. That is the single most useful trick in release engineering, and it is also the one that turns into debt fastest."
        },
        {
          "type": "p",
          "text": "Not all flags are the same, and mixing them is how a codebase ends up with 400 flags nobody understands. **Release flags** hide unfinished or risky work and should live days or weeks; each needs an owner and an expiry. **Ops flags or kill switches** turn off an expensive or risky feature during an incident and may live for years; they default to the safe behaviour. **Experiment flags** split users for measurement. **Permission flags** gate paid plans or beta access. A **dark launch** runs the new path in production without showing the result, for example computing the new price and logging the difference with the old one."
        },
        {
          "type": "p",
          "text": "The mechanism matters because it decides whether your kill switch actually works. Evaluation must be a local function call against rules cached in memory, updated in the background by streaming or polling. If every request calls the flag provider over the network, the provider becomes a single point of failure. If the flag is read once at process start, flipping it does nothing until the next deploy. Percentage rollouts must be sticky: hash the flag key together with the user id into a bucket, so a user stays in or out, and raising 1% to 5% keeps the original 1% enabled."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "A flag evaluator. Notice the order: unloaded rules return the fallback, the kill switch beats every other rule, and the bucket hashes flag key plus user id so it is stable.",
          "source": "import { createHash } from 'node:crypto'\n\n// Rules arrive from the provider in the background; evaluation is a local call.\nexport class Flags {\n  #rules = new Map()\n  #loaded = false\n  load(rules) { this.#rules = new Map(Object.entries(rules)); this.#loaded = true }\n\n  isEnabled(key, { userId = '', fallback = false } = {}) {\n    const rule = this.#rules.get(key)\n    if (!this.#loaded || !rule) return fallback           // provider never delivered rules: safe default\n    if (rule.killed) return false                          // kill switch beats everything\n    if ((rule.allow || []).includes(userId)) return true\n    return bucket(key, userId) < rule.percent              // stable per user and per flag\n  }\n}\n\nexport function bucket(key, userId) {\n  const h = createHash('sha256').update(`${key}:${userId}`).digest()\n  return (h.readUInt32BE(0) / 0x100000000) * 100          // 0 <= bucket < 100\n}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The demo exercises cold start, a 1% rollout over 100000 users, stickiness, widening, and the read-once bug.",
          "source": "import { Flags, bucket } from './flags.mjs'\n\nconst flags = new Flags()\nconsole.log('cold start, no rules  :', flags.isEnabled('new-checkout', { userId: 'u1' }))\n\nflags.load({ 'new-checkout': { percent: 1, allow: ['staff-7'] } })\nconst users = Array.from({ length: 100000 }, (_, i) => `user-${i}`)\nconst on = users.filter((u) => flags.isEnabled('new-checkout', { userId: u })).length\nconsole.log('1% rollout of 100000  :', on, 'users enabled')\nconsole.log('staff allow-list      :', flags.isEnabled('new-checkout', { userId: 'staff-7' }))\n\nconst stable = users.slice(0, 1000).every((u) => flags.isEnabled('new-checkout', { userId: u }) === flags.isEnabled('new-checkout', { userId: u }))\nconsole.log('same user, same answer:', stable)\n\nflags.load({ 'new-checkout': { percent: 5, allow: ['staff-7'] } })\nconst kept = users.filter((u) => bucket('new-checkout', u) < 1).every((u) => flags.isEnabled('new-checkout', { userId: u }))\nconsole.log('1% -> 5% keeps the first 1%:', kept)\n\n// The bug from the practice chain: reading the flag once at import time.\nconst frozen = flags.isEnabled('new-checkout', { userId: 'staff-7' })\nconst checkoutFrozen = () => 'v' + (1 + Number(frozen))\nconst checkoutLive = (u) => 'v' + (1 + Number(flags.isEnabled('new-checkout', { userId: u })))\nflags.load({ 'new-checkout': { percent: 100, killed: true } })\nconsole.log('after kill switch, frozen read :', checkoutFrozen())\nconsole.log('after kill switch, live read   :', checkoutLive('staff-7'))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of `node demo.mjs` (Node 20). The 1008 is the count for these ids; a different hash would give a different number near 1000.",
          "source": "cold start, no rules  : false\n1% rollout of 100000  : 1008 users enabled\nstaff allow-list      : true\nsame user, same answer: true\n1% -> 5% keeps the first 1%: true\nafter kill switch, frozen read : v2\nafter kill switch, live read   : v1"
        },
        {
          "type": "p",
          "text": "Read the last two lines closely. The frozen read still answers v2 after the kill switch fired, because it captured the value once at load. The live read answers v1. In an incident that is the difference between a ten-second mitigation and a redeploy. Also note the first line: with no rules loaded the evaluator returns the fallback. Decide the fallback per flag. New features default off; a kill switch for a dependency you want to protect defaults to the protective state."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: how flag SDKs avoid the hot-path dependency",
          "text": "Flag platforms such as LaunchDarkly and OpenFeature-style SDKs keep rules in process memory and refresh them by streaming or polling, so evaluation makes no network call and an outage leaves you on the last known rules. Whatever you use, test the outage path in a game day: block the provider, restart a pod, and confirm the service starts on defaults within its startup timeout. Log the evaluated flag values with each request so an incident responder can tell which path a user took."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Flag debt",
          "text": "Every flag doubles the paths to test and flags rot. Put an owner, a ticket and an expiry date on each release flag, make removal part of the definition of done, and have CI or a weekly job list flags past expiry. A central list is not enough on its own; enforcement is what keeps the count from growing."
        }
      ]
    },
    {
      "id": "strategies",
      "title": "Deployment strategies: rolling, blue/green, canary and shadow",
      "blocks": [
        {
          "type": "p",
          "text": "A strategy is a rule for how new pods or servers replace old ones and how traffic moves. The choice is a trade between cost, speed of rollback and blast radius, and there is no best answer, only a fit with the workload. **Recreate** stops everything and starts the new version: it is simple and has downtime, so it only suits batch jobs or dev environments. **Rolling** replaces instances a few at a time. It needs only a little surge capacity, but old and new versions serve traffic together, so every change must tolerate mixed versions, and rollback is another rolling update in reverse."
        },
        {
          "type": "p",
          "text": "**Blue/green** runs a complete second environment and flips traffic at the router or load balancer. You pay for roughly double capacity during the switch, but rollback is a routing change that takes seconds, and the old environment is warm. Its weaknesses are that 100% of users move at once, and the database is shared, so a schema or data change is not isolated by the colour. **Canary** sends a small slice of real traffic, for example 5%, to the new version and widens it while metrics stay healthy. The blast radius is small and the signal is real, but you need a traffic splitter, metrics that can distinguish the canary from stable, and enough traffic to see a difference. **Shadow** mirrors production requests to the new version and discards its answers. It validates behaviour and load with zero user impact, but it releases nothing, and anything with side effects such as writes, emails or payments must be stubbed or the shadow will duplicate them."
        },
        {
          "type": "p",
          "text": "The numbers below make the trade-off concrete. The model is deliberately simple: 20 pods, 0.5 CPU per pod, 45 seconds per batch. For Kubernetes rolling updates, `maxSurge` rounds up and `maxUnavailable` rounds down, and both default to 25% (see the Deployment documentation in the sources). Setting `maxUnavailable: 0` means capacity never dips during the update, at the price of a slower rollout."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The model: one function per strategy. Compare peak_pods (what you pay for) with rollback_s (how fast you escape).",
          "source": "\"\"\"Capacity and rollback arithmetic for the four release strategies.\"\"\"\nimport math\n\nREPLICAS = 20            # pods per version\nPOD_CPU = 0.5            # cores per pod\nROLL_STEP_SECONDS = 45   # time for one batch: start pod, pass readiness\n\ndef rolling(replicas, surge_pct, unavail_pct):\n    surge = math.ceil(replicas * surge_pct / 100)          # Kubernetes rounds surge up\n    unavail = math.floor(replicas * unavail_pct / 100)     # and unavailable down\n    batch = max(1, surge + unavail)\n    steps = math.ceil(replicas / batch)\n    return dict(peak_pods=replicas + surge, min_ready=replicas - unavail,\n                rollout_s=steps * ROLL_STEP_SECONDS, rollback_s=steps * ROLL_STEP_SECONDS)\n\ndef blue_green(replicas):\n    return dict(peak_pods=2 * replicas, min_ready=replicas, rollout_s=ROLL_STEP_SECONDS * 2, rollback_s=5)\n\ndef canary(replicas, weights=(5, 25, 50, 100), soak_s=300):\n    return dict(peak_pods=replicas + math.ceil(replicas * 0.25), min_ready=replicas,\n                rollout_s=len(weights) * soak_s, rollback_s=10)\n\ndef shadow(replicas):\n    return dict(peak_pods=2 * replicas, min_ready=replicas, rollout_s=0, rollback_s=0)\n\nrows = [\n    (\"rolling 25%/25%\", rolling(REPLICAS, 25, 25)),\n    (\"rolling 25%/0\",   rolling(REPLICAS, 25, 0)),\n    (\"blue/green\",      blue_green(REPLICAS)),\n    (\"canary 4 steps\",  canary(REPLICAS)),\n    (\"shadow\",          shadow(REPLICAS)),\n]\nprint(f\"{'strategy':<17}{'peak pods':>10}{'min ready':>10}{'extra cpu':>10}{'rollout s':>10}{'rollback s':>11}\")\nfor name, r in rows:\n    extra = (r['peak_pods'] - REPLICAS) * POD_CPU\n    print(f\"{name:<17}{r['peak_pods']:>10}{r['min_ready']:>10}{extra:>10.1f}{r['rollout_s']:>10}{r['rollback_s']:>11}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. The figures come from the model constants above, not from a measurement of any cluster.",
          "source": "strategy          peak pods min ready extra cpu rollout s rollback s\nrolling 25%/25%          25        15       2.5        90         90\nrolling 25%/0            25        20       2.5       180        180\nblue/green               40        20      10.0        90          5\ncanary 4 steps           25        20       2.5      1200         10\nshadow                   40        20      10.0         0          0"
        },
        {
          "type": "p",
          "text": "Read the table as a decision aid. Rolling with `25%/0` keeps full capacity but takes four batches of 45 seconds to roll out and the same to roll back. Blue/green costs 10 extra cores for the window and rolls back in seconds. Canary is the cheapest way to get a fast rollback, because rollback is moving weight from 5% to 0 and the extra capacity is only the canary pods, but its rollout takes 20 minutes here because each of four steps soaks for 5 minutes. For a payments API I would default to canary with automated analysis, and use blue/green for risky infrastructure changes where a clean switch matters more than gradual exposure."
        },
        {
          "type": "p",
          "text": "Mixed versions are the failure mode of rolling updates. For a period, some requests hit v1 and some hit v2, and a single user can bounce between them. The simulation below prints the version mix tick by tick for 10 replicas with `maxSurge` 3 and `maxUnavailable` 0. Anything that breaks when both versions run (a changed cache key format, an incompatible message schema, an API a client calls twice) will break during exactly this window, which is why backward compatibility with the previous version is a release gate and not a nicety."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A tiny rolling-update simulator. It assumes pods become ready instantly, so real rollouts are slower; the version mix is what it shows.",
          "source": "\"\"\"Simulate a rolling update batch by batch and print the version mix serving traffic.\"\"\"\nimport math\nreplicas, surge, unavail = 10, 3, 0\nold, new, ready_new = replicas, 0, 0\ntick = 0\nprint(\"tick  old new  serving-old  serving-new  new-share\")\nwhile old > 0 or new < replicas:\n    tick += 1\n    can_add = min(replicas + surge - (old + new), replicas - new)\n    new += max(can_add, 0)\n    ready_new = new\n    removable = max(0, (old + ready_new) - (replicas - unavail))\n    old -= min(old, removable)\n    total = old + ready_new\n    print(f\"{tick:>4}  {old:>3} {new:>3}  {old:>11}  {ready_new:>11}  {ready_new/total:>8.0%}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output: the share of traffic on the new version at each tick.",
          "source": "tick  old new  serving-old  serving-new  new-share\n   1    7   3            7            3       30%\n   2    4   6            4            6       60%\n   3    1   9            1            9       90%\n   4    0  10            0           10      100%"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: what the platforms document",
          "text": "The Kubernetes Deployment documentation describes the rolling update as the default strategy with `maxSurge` and `maxUnavailable` both defaulting to 25%, and it keeps 10 old ReplicaSets by default (`revisionHistoryLimit`) so the rollout undo command has something to return to. Argo Rollouts adds canary and blue/green strategies with metric analysis on top of the same primitives. If you set `revisionHistoryLimit: 0` to tidy up, you have also removed your rollback target."
        }
      ]
    },
    {
      "id": "draining",
      "title": "Graceful rollouts: readiness, SIGTERM and connection draining",
      "blocks": [
        {
          "type": "p",
          "text": "A strategy only works if instances join and leave traffic cleanly. When a pod starts, it must receive requests only after it can serve them: that is the **readiness probe**. When a pod is terminated, the kubelet sends SIGTERM, and in parallel the endpoint is removed from Services. Those two events are not synchronized. For a few seconds a load balancer or kube-proxy rule may still send new connections to a pod that has already received SIGTERM, and a process that exits immediately drops them. That is the origin of the 502 burst on every deploy that people blame on the platform."
        },
        {
          "type": "p",
          "text": "The fix has three parts. First, a `preStop` delay (a short sleep) gives endpoint removal time to propagate before the process begins shutting down. Second, the application handles SIGTERM by failing readiness, refusing new work, finishing in-flight requests, closing idle connections, and then exiting with code 0. Third, `terminationGracePeriodSeconds` must be longer than the preStop delay plus the longest drain, because after that period the kubelet sends SIGKILL. Two practical traps: a `sleep` preStop needs a `sleep` binary in the image, which distroless images lack, and the preStop time counts against the grace period. For long-lived connections such as websockets, tell clients to reconnect with exponential backoff and jitter so a deploy cannot become a reconnect storm."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "A server that drains. The DRAIN_DELAY_MS timer stands in for the preStop sleep; server.close stops accepting and waits for open requests.",
          "source": "// Graceful shutdown: stop accepting, finish in-flight work, then exit.\nimport http from 'node:http'\n\nlet ready = true\nlet inFlight = 0\nconst DRAIN_DELAY_MS = Number(process.env.DRAIN_DELAY_MS || 2000) // stands in for the preStop sleep\n\nconst server = http.createServer((req, res) => {\n  if (req.url === '/readyz') {\n    res.statusCode = 503\n    if (ready) res.statusCode = 200\n    return res.end(['draining\\n', 'ready\\n'][Number(ready)])\n  }\n  inFlight++\n  setTimeout(() => { // a slow request: 3 seconds of \"work\"\n    res.end('done\\n')\n    inFlight--\n  }, 3000)\n})\n\nserver.listen(18080, () => console.log('listening, pid', process.pid))\n\nprocess.on('SIGTERM', () => {\n  const t0 = Date.now()\n  console.log('SIGTERM: readiness off, in-flight =', inFlight)\n  ready = false\n  setTimeout(() => {\n    server.close(() => { // stops new connections, waits for open ones\n      console.log(`drained after ${Date.now() - t0} ms, exiting 0`)\n      process.exit(0)\n    })\n    server.closeIdleConnections()\n  }, DRAIN_DELAY_MS)\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The driver: start the server, begin a 3-second request, send SIGTERM mid-request, probe readiness, then try a new request after the drain.",
          "source": "#!/usr/bin/env bash\nnode server.mjs & PID=$!\nsleep 0.5\ncurl -s localhost:18080/slow -w 'slow request: HTTP %{http_code} after %{time_total}s\\n' &\nsleep 0.5\nkill -TERM $PID\nsleep 0.3\ncurl -s localhost:18080/readyz -w 'readyz during drain: HTTP %{http_code}\\n'\nsleep 3\ncurl -s -m 2 localhost:18080/slow -o /dev/null -w 'new request after drain: HTTP %{http_code}\\n' || echo 'new request after drain: connection refused'\nwait"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (timings are machine-dependent). The slow request that was in flight when SIGTERM arrived still completes with HTTP 200, readiness reports draining, and a request after the drain is refused.",
          "source": "listening, pid 95219\nSIGTERM: readiness off, in-flight = 1\ndraining\nreadyz during drain: HTTP 503\ndone\nslow request: HTTP 200 after 3.004094s\ndrained after 2506 ms, exiting 0\nnew request after drain: HTTP 000\nnew request after drain: connection refused"
        },
        {
          "type": "p",
          "text": "The same behaviour expressed as Kubernetes settings is below. The file is a template that was not applied to a cluster. `maxUnavailable: 0` with a readiness probe means capacity never drops, and the grace period of 60 seconds covers a 10 second preStop plus a drain of up to 50 seconds."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Deployment settings for a graceful rolling update. The arithmetic to check: 10 s preStop plus the longest drain must stay under 60 s.",
          "source": "spec:\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxUnavailable: 0\n      maxSurge: 25%\n  template:\n    spec:\n      terminationGracePeriodSeconds: 60\n      containers:\n        - name: api\n          readinessProbe:\n            httpGet: { path: /readyz, port: 18080 }\n            periodSeconds: 5\n          lifecycle:\n            preStop:\n              exec:\n                command: [\"sleep\", \"10\"]"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the websocket service melted on every deploy",
          "text": "A service with 40,000 websocket clients on 10 pods runs a rolling update with no preStop and an instant exit. Each pod holds 4,000 connections, so each batch disconnects 4,000 clients that all reconnect within a second against the remaining pods, then the next batch repeats it. With client backoff of exactly 1 second and no jitter, the reconnects arrive in synchronized waves. Add full jitter over 30 seconds and 4,000 reconnects spread to about 133 per second (4000 / 30). The signals to watch are reconnect rate, 5xx rate and connection count per pod during a deploy, compared with a baseline day."
        }
      ]
    },
    {
      "id": "migrations",
      "title": "Database migrations: expand, migrate, contract",
      "blocks": [
        {
          "type": "p",
          "text": "The database is the part of a release you cannot roll back by redeploying. During any deploy, old and new application versions run against the same schema at the same time, and the rollback path is the old version running against whatever state the new version left behind. A schema change that only the new version understands turns every deploy into a one-way door. The rule that follows is simple: **application rollback must never depend on schema rollback**. You get there by making every schema change compatible with the previous app version, in separate steps spread over separate releases."
        },
        {
          "type": "p",
          "text": "The pattern is called **expand/contract** (also parallel change). **Expand**: add the new structure alongside the old one, nullable and unused, which is backward compatible because old code ignores it. **Migrate**: ship code that writes to both, reads from the new one with a fallback, and backfill existing rows in small batches. **Contract**: after every running version and every job, report and replica consumer has stopped using the old column, drop it in a later release. Renaming `users.name` to `users.full_name` is therefore at least three releases, not one statement. Anything destructive (drop, lossy rewrite) belongs in the last step, behind its own approval, because it is the one step you cannot undo with a down script."
        },
        {
          "type": "p",
          "text": "Each statement also has its own lock behaviour, and that is where outages come from. In PostgreSQL most `ALTER TABLE` forms take an `ACCESS EXCLUSIVE` lock, which blocks every read and write on the table. The statement itself may run in milliseconds, but if it has to wait for a long-running transaction, every query that arrives after it queues behind it. Two defences: set `lock_timeout` so a migration fails fast instead of queuing the whole application, and use the two-phase constraint pattern. `ADD CONSTRAINT ... CHECK (...) NOT VALID` enforces the rule for new writes without scanning old rows; `VALIDATE CONSTRAINT` then scans with only a `SHARE UPDATE EXCLUSIVE` lock, which allows normal reads and writes (PostgreSQL ALTER TABLE documentation, in the sources). A validated CHECK also lets `SET NOT NULL` skip its own scan."
        },
        {
          "type": "p",
          "text": "First, the naive rename against the currently running app version. The setup creates 100,000 users (the SQL is listed in Lab 4; the table is small on purpose so it fits any laptop). The old version's query is what fails."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "The one-step rename, wrapped in a transaction you roll back. It is what many first migrations look like.",
          "source": "BEGIN;\nALTER TABLE users RENAME COLUMN name TO full_name;\n-- what the currently running (old) app version does on every request:\nSELECT id, name FROM users WHERE id = 42;\nROLLBACK;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. Every request from the old application version would fail with this error the moment the rename committed.",
          "source": "### 02-bad-rename\npsql:02-bad-rename.sql:4: ERROR:  column \"name\" does not exist\nLINE 1: SELECT id, name FROM users WHERE id = 42;\n                   ^"
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Expand: the new column is additive, the old column stops being NOT NULL so new code can write only the new column, and a trigger keeps both in step for writers on either version.",
          "source": "-- EXPAND: purely additive, safe for the old app\nALTER TABLE users ADD COLUMN full_name text;\nALTER TABLE users ALTER COLUMN name DROP NOT NULL;   -- so new code may write only full_name\n\n-- DUAL-WRITE for old code that still writes only name (and new code that writes only full_name)\nCREATE OR REPLACE FUNCTION users_sync_names() RETURNS trigger AS $$\nBEGIN\n  IF NEW.full_name IS NULL THEN NEW.full_name := NEW.name; END IF;\n  IF NEW.name IS NULL THEN NEW.name := NEW.full_name; END IF;\n  RETURN NEW;\nEND $$ LANGUAGE plpgsql;\nCREATE TRIGGER users_sync BEFORE INSERT OR UPDATE ON users\n  FOR EACH ROW EXECUTE FUNCTION users_sync_names();\n\n-- old app still works\nINSERT INTO users (name, email) VALUES ('old-code-writes-name', 'old@example.com') RETURNING id, name, full_name;\n-- new app writes only the new column\nINSERT INTO users (full_name, email) VALUES ('new-code-writes-full-name', 'new@example.com') RETURNING id, name, full_name;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. A write from old code (name only) and a write from new code (full_name only) both leave both columns populated.",
          "source": "### 03-expand\n   id   |         name         |      full_name       \n--------+----------------------+----------------------\n 100001 | old-code-writes-name | old-code-writes-name\n(1 row)\n\n   id   |           name            |         full_name         \n--------+---------------------------+---------------------------\n 100002 | new-code-writes-full-name | new-code-writes-full-name\n(1 row)\n"
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Backfill in committed batches. COMMIT inside a DO block works because the block runs outside an explicit transaction (PostgreSQL 11 and later).",
          "source": "-- BACKFILL in committed batches so locks and replication lag stay small\nDO $$\nDECLARE n int;\nBEGIN\n  LOOP\n    UPDATE users SET full_name = name\n     WHERE id IN (SELECT id FROM users WHERE full_name IS NULL LIMIT 25000);\n    GET DIAGNOSTICS n = ROW_COUNT;\n    EXIT WHEN n = 0;\n    COMMIT;\n    RAISE NOTICE 'backfilled % rows', n;\n  END LOOP;\nEND $$;\nSELECT count(*) FILTER (WHERE full_name IS NULL) AS still_null FROM users;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. Four batches of 25,000 rows, then no NULLs left. The two rows inserted during expand were already populated by the trigger.",
          "source": "### 04-backfill\npsql:04-backfill.sql:13: NOTICE:  backfilled 25000 rows\npsql:04-backfill.sql:13: NOTICE:  backfilled 25000 rows\npsql:04-backfill.sql:13: NOTICE:  backfilled 25000 rows\npsql:04-backfill.sql:13: NOTICE:  backfilled 25000 rows\n still_null \n------------\n          0\n(1 row)\n"
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Enforce NOT NULL without a long exclusive scan: NOT VALID, VALIDATE, then SET NOT NULL, then drop the helper constraint.",
          "source": "\\timing on\nSET lock_timeout = '2s';\nALTER TABLE users ADD CONSTRAINT full_name_set CHECK (full_name IS NOT NULL) NOT VALID;\nALTER TABLE users VALIDATE CONSTRAINT full_name_set;\nALTER TABLE users ALTER COLUMN full_name SET NOT NULL;   -- no scan: the validated CHECK proves it\nALTER TABLE users DROP CONSTRAINT full_name_set;\n\\timing off\nSELECT conname, convalidated FROM pg_constraint WHERE conrelid = 'users'::regclass AND contype = 'c';"
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "A proof that the validated CHECK matters. Setting client_min_messages to debug1 makes PostgreSQL report when it scans the table.",
          "source": "-- Check whether SET NOT NULL scans the table. DEBUG1 prints \"verifying table\" when it does.\nCREATE TABLE t_plain AS SELECT g AS id, 'v' || g AS v FROM generate_series(1, 100000) g;\nCREATE TABLE t_checked AS SELECT * FROM t_plain;\nSET client_min_messages = debug1;\n\n\\echo '--- plain SET NOT NULL'\nALTER TABLE t_plain ALTER COLUMN v SET NOT NULL;\n\n\\echo '--- with a validated CHECK first'\nALTER TABLE t_checked ADD CONSTRAINT v_set CHECK (v IS NOT NULL) NOT VALID;\nALTER TABLE t_checked VALIDATE CONSTRAINT v_set;\nALTER TABLE t_checked ALTER COLUMN v SET NOT NULL;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output (PostgreSQL 17.6). The first ALTER logs a table verification scan. In the second table, the scan is the one done by VALIDATE CONSTRAINT, and the final SET NOT NULL logs that existing constraints are sufficient, so it does not scan again.",
          "source": "--- plain SET NOT NULL\npsql:06-proof.sql:7: DEBUG:  verifying table \"t_plain\"\n--- with a validated CHECK first\npsql:06-proof.sql:11: DEBUG:  verifying table \"t_checked\"\npsql:06-proof.sql:12: DEBUG:  existing constraints on column \"t_checked.v\" are sufficient to prove that it does not contain nulls"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Version-sensitive",
          "text": "The scan skip for SET NOT NULL via a valid CHECK constraint is documented for current PostgreSQL and the output above is from 17.6. Other engines differ: MySQL online DDL, SQL Server and Oracle each have their own rules for which ALTER forms lock or rewrite. Check your engine's documentation and rehearse on a production-sized copy before you rely on any of this."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the rollback failed",
          "text": "A release drops the legacy column `users.name` in the same deploy that stops reading it. Errors climb, and the team rolls the application back in four minutes. The old image starts, runs `SELECT id, name FROM users`, and fails on every request because the column is gone. The data cannot be restored by a down migration; only a backup or point-in-time recovery can bring it back, and that loses everything written since. Had the drop been a separate release a week later, the rollback would have been a plain redeploy. The decision rule: if the previous version cannot run on the new schema, that release is a one-way door and needs the one-way-door process (rehearsal, backup, approval)."
        }
      ]
    },
    {
      "id": "pipeline-design",
      "title": "Pipeline design: fast feedback, parallel stages and flaky tests",
      "blocks": [
        {
          "type": "p",
          "text": "A pipeline is a program whose input is a commit and whose output is a decision: is this safe to merge or ship. Its quality is measured by two numbers that pull against each other. **Feedback time**: how long until a developer learns the answer. **Trust**: how often a red build means a real bug. A 45 minute pipeline that fails randomly teaches people to batch their changes, re-run until green and ignore red, and each of those habits makes releases larger and riskier. That is why pipeline design sits inside release engineering and not beside it."
        },
        {
          "type": "p",
          "text": "Order checks by cost and fail early. Formatting, lint, type checking and secret scanning take seconds and catch the most embarrassing mistakes, so they run first. Unit tests form the wide base of the **test pyramid**: many, fast, isolated. Integration tests, which need databases or other services, run next. A small number of end-to-end tests sit at the top because they are slow and the flakiest. Then change the structure: stages that do not depend on each other run in parallel, large suites are sharded across runners, dependencies and build layers are cached, the artifact is built once, and in a monorepo only the affected projects run. The useful mental model is a dependency graph: the wall-clock time is the length of the **critical path**, not the sum of the stages, so only work on the critical path makes the pipeline faster."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A critical-path calculator for a dependency graph of stages. Minutes are example figures for a mid-sized service, not benchmarks.",
          "source": "\"\"\"Compare a sequential pipeline with the same jobs run as a dependency graph.\"\"\"\nSTAGES = {            # name: (minutes, depends_on)\n    \"install\":   (3,  []),\n    \"lint\":      (1,  [\"install\"]),\n    \"typecheck\": (2,  [\"install\"]),\n    \"unit\":      (6,  [\"install\"]),\n    \"build\":     (4,  [\"install\"]),\n    \"integration\": (9, [\"build\"]),\n    \"e2e\":       (14, [\"build\"]),\n    \"scan\":      (3,  [\"build\"]),\n}\n\nsequential = sum(m for m, _ in STAGES.values())\n\nfinish = {}\ndef done_at(name):\n    if name not in finish:\n        minutes, deps = STAGES[name]\n        finish[name] = minutes + max((done_at(d) for d in deps), default=0)\n    return finish[name]\n\nwall = max(done_at(n) for n in STAGES)\ntail = max(STAGES, key=done_at)\nchain = [tail]\nwhile STAGES[chain[-1]][1]:\n    chain.append(max(STAGES[chain[-1]][1], key=done_at))\n\nprint(f\"sequential: {sequential} min\")\nprint(f\"as a graph: {wall} min\")\nprint(\"critical path:\", \" -> \".join(reversed(chain)))\n\ne2e_shards = 4\nSTAGES[\"e2e\"] = (14 / e2e_shards, [\"build\"]); finish.clear()\nprint(f\"e2e in {e2e_shards} shards: {max(done_at(n) for n in STAGES):.1f} min\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. Running the same 42 minutes of work as a graph gives 21 minutes. Sharding e2e four ways helps less than it looks: the critical path moves to the integration tests.",
          "source": "sequential: 42 min\nas a graph: 21 min\ncritical path: install -> build -> e2e\ne2e in 4 shards: 16.0 min"
        },
        {
          "type": "p",
          "text": "Flaky tests are the other half. A flaky test passes and fails on the same code. Retrying blindly hides the signal and lets racy bugs reach production; deleting the test loses coverage. What works is a process: detect flakes from history automatically (the same commit with both outcomes is a strong signal), move them out of the blocking path into a quarantine, give each an owner and a deadline, and fix the root cause, which is usually shared state, time, ordering or an uncontrolled external call. A test that fails every time is not flaky; it is telling you about a bug."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Flake detection from run history: a test that has both outcomes on one commit.",
          "source": "\"\"\"Find flaky tests: same commit, both outcomes.\"\"\"\nimport csv, io, collections\nHISTORY = \"\"\"commit,test,result\na1,test_checkout,pass\na1,test_checkout,fail\na1,test_search,pass\nb2,test_checkout,pass\nb2,test_search,pass\nb2,test_refund,fail\nc3,test_checkout,fail\nc3,test_checkout,pass\nc3,test_refund,fail\nc3,test_search,pass\nd4,test_refund,fail\nd4,test_checkout,pass\n\"\"\"\nseen = collections.defaultdict(set)\nruns = collections.Counter()\nfails = collections.Counter()\nfor row in csv.DictReader(io.StringIO(HISTORY)):\n    seen[(row[\"test\"], row[\"commit\"])].add(row[\"result\"])\n    runs[row[\"test\"]] += 1\n    fails[row[\"test\"]] += row[\"result\"] == \"fail\"\n\nflaky = collections.Counter()\nfor (test, commit), outcomes in seen.items():\n    if outcomes == {\"pass\", \"fail\"}:\n        flaky[test] += 1\n\nprint(f\"{'test':<16}{'runs':>5}{'fail%':>7}{'commits with both outcomes':>28}  verdict\")\nfor test in sorted(runs):\n    verdict = \"FLAKY: quarantine, assign owner\" if flaky[test] else (\"consistently failing: real bug\" if fails[test] == runs[test] else \"ok\")\n    print(f\"{test:<16}{runs[test]:>5}{fails[test]/runs[test]:>7.0%}{flaky[test]:>28}  {verdict}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. test_checkout fails one run in three with no code change, and test_refund fails every time, which is a different problem needing a different response.",
          "source": "test             runs  fail%  commits with both outcomes  verdict\ntest_checkout       6    33%                           2  FLAKY: quarantine, assign owner\ntest_refund         3   100%                           0  consistently failing: real bug\ntest_search         3     0%                           0  ok"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: trunk-based development and DORA",
          "text": "The DORA research (dora.dev, in the sources) lists trunk-based development, continuous integration and test automation among the capabilities that predict software delivery performance, and it measures lead time as the time from commit to running in production. A rule of thumb many teams use is a ten-minute budget for the blocking pre-merge checks; it is a convention, not a measured threshold, so pick your own number from your p50 and p95 pipeline durations and review it quarterly."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "When long-lived release branches are right",
          "text": "If you ship several supported versions at once (a library, an on-premises product, a mobile app with slow adoption), cut short-lived release branches from trunk for backports and hotfixes. The anti-pattern is a permanent branch that carries ongoing development and defers integration; that is where the painful big-bang merge comes from."
        }
      ]
    },
    {
      "id": "versioning-artifacts",
      "title": "Versions, changelogs and one immutable artifact",
      "blocks": [
        {
          "type": "p",
          "text": "A version is a promise to the people who depend on you. **Semantic Versioning 2.0.0** defines it as MAJOR.MINOR.PATCH: increment MAJOR for incompatible API changes, MINOR for backward-compatible functionality, PATCH for backward-compatible bug fixes (semver.org). It matters most for libraries and public APIs, where consumers use the number to decide whether an upgrade is safe. For internal services, the commit SHA or the image digest is the useful identifier, and a semver tag is a human label. Two precedence rules trip people up: a pre-release such as `1.2.0-rc.1` sorts below `1.2.0`, and build metadata after `+` is ignored when ordering, so `1.2.0+build.7` and `1.2.0+build.9` have the same precedence. And never sort versions as strings."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "SemVer precedence in 15 lines, for the rules that surprise people: pre-release before release, build metadata ignored, numeric not lexical.",
          "source": "\"\"\"Semantic Version 2.0.0 precedence: pre-releases sort before the release, build metadata is ignored.\"\"\"\n\ndef key(v):\n    core, _, _build = v.partition(\"+\")                   # build metadata never affects ordering\n    core, _, pre = core.partition(\"-\")\n    major, minor, patch = core.split(\".\")\n    pre = pre or None\n    parts = []\n    if pre is None:\n        parts.append((1,))                       # a release outranks any pre-release of the same x.y.z\n    else:\n        ids = [(0, int(i)) if i.isdigit() else (1, i) for i in pre.split(\".\")]\n        parts.append((0, ids))\n    return (int(major), int(minor), int(patch), parts)\n\nversions = [\"1.10.0\", \"1.2.0\", \"1.2.0-rc.1\", \"1.2.0-beta.11\", \"1.2.0-beta.2\", \"1.2.0+build.7\", \"1.2.0+build.9\", \"2.0.0-alpha\"]\nfor v in sorted(versions, key=key):\n    print(v)\nprint(\"1.2.0+build.7 == 1.2.0+build.9 for ordering:\", key(\"1.2.0+build.7\") == key(\"1.2.0+build.9\"))\nprint(\"string sort puts 1.10.0 before 1.2.0:\", sorted([\"1.10.0\", \"1.2.0\"])[0])"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output.",
          "source": "1.2.0-beta.2\n1.2.0-beta.11\n1.2.0-rc.1\n1.2.0\n1.2.0+build.7\n1.2.0+build.9\n1.10.0\n2.0.0-alpha\n1.2.0+build.7 == 1.2.0+build.9 for ordering: True\nstring sort puts 1.10.0 before 1.2.0: 1.10.0"
        },
        {
          "type": "p",
          "text": "Choosing the next version by hand does not scale. **Conventional Commits** gives commit messages a machine-readable shape: `feat:` for a new feature, `fix:` for a bug fix, and a breaking change marked either by `!` before the colon or a `BREAKING CHANGE:` footer. The specification maps them to SemVer: fix to PATCH, feat to MINOR, breaking change to MAJOR (conventionalcommits.org). Tools such as release-please and semantic-release read the history, pick the version, write the changelog and create the tag, so releasing becomes a by-product of merging. Lab 2 builds a miniature version so you can see the algorithm instead of treating it as magic. Enforce the format with a pull request title check; a squash-merge workflow makes the PR title the commit message."
        },
        {
          "type": "p",
          "text": "The second principle is **build once, promote the same artifact**. CI builds the image a single time, tags it with the commit SHA, pushes it, and records the digest. Staging and production deploy that digest. If production rebuilds, you ship something that was never tested: base images move, dependency resolution changes, timestamps differ. Tags are mutable pointers (anyone with push access can repoint `latest`), while a digest is the hash of the content, so a deploy by digest cannot change underneath you. Configuration differs per environment; the binary does not. The toy registry below shows the failure in a dozen lines."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A toy content-addressed registry. Tags are a dictionary that can be overwritten; digests are hashes of bytes.",
          "source": "\"\"\"A toy content-addressed registry: tags are mutable pointers, digests are hashes of bytes.\"\"\"\nimport hashlib\n\nblobs, tags = {}, {}\n\ndef push(tag, content: bytes):\n    digest = \"sha256:\" + hashlib.sha256(content).hexdigest()\n    blobs[digest] = content\n    tags[tag] = digest\n    return digest\n\nbuilt_once = push(\"app:latest\", b\"image built from commit 3f9c1d2 with node 20.11\")\ntested_digest = built_once                                   # what staging ran\nprint(\"staging tested  :\", tested_digest[:19] + \"...\")\n\n# Someone rebuilds overnight: the base image moved, so the bytes differ. Same tag.\npush(\"app:latest\", b\"image built from commit 3f9c1d2 with node 20.12\")\nprint(\"app:latest now  :\", tags[\"app:latest\"][:19] + \"...\")\nprint(\"tag still points to what staging tested:\", tags[\"app:latest\"] == tested_digest)\nprint(\"digest still points to what staging tested:\", blobs[tested_digest] == b\"image built from commit 3f9c1d2 with node 20.11\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. The tag moved after staging tested the first build; the digest still names the tested bytes.",
          "source": "staging tested  : sha256:3c8be98d3f4a...\napp:latest now  : sha256:508b7ffa4cb3...\ntag still points to what staging tested: False\ndigest still points to what staging tested: True"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The promotion shape in a workflow: the build job exports the digest and every later job deploys by digest. Compare with the bug where production rebuilds and deploys a tag.",
          "source": "jobs:\n  build:\n    runs-on: ubuntu-latest\n    outputs:\n      digest: ${{ steps.push.outputs.digest }}\n    steps:\n      - id: push\n        run: ./build-and-push.sh        # prints digest=sha256:... to $GITHUB_OUTPUT\n  staging:\n    needs: build\n    runs-on: ubuntu-latest\n    steps:\n      - run: ./deploy.sh staging app@${{ needs.build.outputs.digest }}\n  production:\n    needs: staging\n    environment: production\n    runs-on: ubuntu-latest\n    steps:\n      - run: ./deploy.sh production app@${{ needs.build.outputs.digest }}"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: provenance and immutability",
          "text": "Registries such as Amazon ECR and GitHub Container Registry support immutable tags or digest references; turn tag immutability on where your registry offers it, and have deploy tooling accept only digests. The next sections cover how signing and provenance attach a record of who built the digest."
        }
      ]
    },
    {
      "id": "actions-hardening",
      "title": "GitHub Actions security: pinning, token scope and script injection",
      "blocks": [
        {
          "type": "p",
          "text": "A CI workflow is code that runs with credentials, triggered by events that outsiders can cause. That makes it one of the most attractive targets in your organisation, and three habits close most of the doors. The first is **pinning**. `uses: some-org/tool@v2` points at a tag, and a tag is a mutable pointer: if the maintainer's account is compromised or the tag is force-moved, your next run executes the attacker's code with whatever the job can reach. A full 40-character commit SHA is content-addressed and cannot be silently changed. GitHub's secure-use guidance says to pin actions to a commit SHA, and to check that the SHA comes from the action's own repository and not a fork. Keep the version in a trailing comment so humans can read it, and let Dependabot's `github-actions` ecosystem or Renovate open reviewable update pull requests, so pinning does not mean never patching."
        },
        {
          "type": "p",
          "text": "The second habit is **least privilege for the token**. Every run gets a `GITHUB_TOKEN`; set `permissions: contents: read` at the top of each workflow and grant more scopes per job only where needed, for example `id-token: write` for cloud login or `pull-requests: write` for a labeller. Set the repository default to read-only in settings too, so a workflow that forgets the block is still safe. If a step is compromised, the blast radius is what the token can do."
        },
        {
          "type": "p",
          "text": "The third is **script injection**. Expressions such as `${{ github.event.pull_request.title }}` are expanded into the workflow text before the shell sees it. Inside a `run:` block, whoever controls that value controls your script. Titles, branch names, issue bodies, commit messages and comments are all attacker-controlled. The fix, which GitHub documents, is an intermediate **environment variable**: the expression is evaluated once into an env var, and the shell reads it as data, which is never re-parsed as code. Using an action with typed inputs avoids the problem too. The simulation below does exactly what the runner does, text substitution and then bash, with a harmless payload that only creates a file."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Script injection in miniature. The unsafe branch substitutes the title into the script text; the safe branch passes it as an environment variable.",
          "source": "#!/usr/bin/env bash\n# Simulates what the runner does: expression expansion is plain text substitution, then bash runs the result.\ncd \"$(mktemp -d)\"\nTITLE='x\"; touch PWNED; echo \"'\n\n# Unsafe: ${{ ... }} is substituted into the script text BEFORE the shell parses it.\nSCRIPT='echo \"Thanks for '\"$TITLE\"'\"'\necho \"script the shell receives: $SCRIPT\"\nbash -c \"$SCRIPT\" >/dev/null\necho \"unsafe: files created -> $(ls)\"\nrm -f PWNED\n\n# Safe: the value travels as an environment variable and is only ever data.\nTITLE=\"$TITLE\" bash -c 'echo \"Thanks for $TITLE\"'\necho \"safe:   files created -> $(ls | tr -d '\\n')(none)\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output (real, local, harmless payload). In the unsafe case the title closed the string and ran `touch PWNED`. In the safe case the same title is printed as text and nothing is created.",
          "source": "script the shell receives: echo \"Thanks for x\"; touch PWNED; echo \"\"\nunsafe: files created -> PWNED\nThanks for x\"; touch PWNED; echo \"\nsafe:   files created -> (none)"
        },
        {
          "type": "p",
          "text": "`pull_request_target` deserves its own warning. It runs in the context of the base repository, with a write-capable token and access to secrets, even when the pull request comes from a fork. That is acceptable only if the workflow never checks out and executes the fork's code. The classic mistake is `actions/checkout` with `ref: ${{ github.event.pull_request.head.sha }}` followed by a build, which hands your secrets to the contributor. GitHub's guidance is to avoid these triggers unless necessary and never to check out untrusted code in them. Use plain `pull_request` to build and test untrusted code, and keep `pull_request_target` for jobs such as labelling that run no PR code."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A workflow with four problems: it uses pull_request_target, checks out the PR head, references third-party actions by tag and branch, and splices the title into a script. Lab 1 lints and fixes it.",
          "source": "name: greet\non:\n  pull_request_target:\n    types: [opened]\njobs:\n  greet:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ github.event.pull_request.head.sha }}\n      - uses: third-party/setup-tool@main\n      - run: echo \"Thanks for ${{ github.event.pull_request.title }}\"\n      - run: npm ci && npm test"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: what GitHub recommends",
          "text": "GitHub's Secure use reference recommends pinning actions to a full-length commit SHA, setting the minimum `GITHUB_TOKEN` permissions starting from read-only, passing untrusted values through an intermediate environment variable, and not checking out untrusted code in privileged triggers. It also mentions workflow dependency lockfiles as a stronger option for repositories that can adopt them; check the current status of that feature before relying on it."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Cache poisoning and third-party actions",
          "text": "Caches written by an untrusted pull request can be restored by a privileged workflow. Keep release and deploy workflows from restoring caches that forks could have written, and prefer a few lines of shell over a third-party action for trivial tasks, since every action is supply-chain surface."
        }
      ]
    },
    {
      "id": "oidc",
      "title": "OIDC to the cloud: short-lived credentials instead of stored keys",
      "blocks": [
        {
          "type": "p",
          "text": "The old way to let a pipeline push to AWS is an IAM user with an access key stored as a repository secret. That key is long-lived, it is copied into every fork-safe-looking place a secret can go, nobody rotates it, and if it leaks it works until someone notices. OpenID Connect replaces it. Each job can ask GitHub for a short-lived signed token (a JWT) describing the run: the repository, the branch or environment, the workflow, the audience. AWS is configured to trust GitHub as an identity provider (issuer `https://token.actions.githubusercontent.com`), and an IAM role carries a **trust policy** saying which tokens may assume it. The job exchanges its token for temporary credentials through `sts:AssumeRoleWithWebIdentity`. Nothing long-lived is stored anywhere."
        },
        {
          "type": "p",
          "text": "The security lives entirely in the trust policy conditions, so they deserve care. The audience claim `aud` must equal `sts.amazonaws.com` for the official AWS action. The subject claim `sub` encodes where the run came from, and its shape depends on the trigger. GitHub's AWS guide gives these formats: a branch is `repo:octo-org/octo-repo:ref:refs/heads/octo-branch`, and a job that declares an environment is `repo:ORG-NAME/REPO-NAME:environment:ENVIRONMENT-NAME`. That second form is why adding `environment: production` to a job can suddenly break a role that was scoped to a branch. The guide's own example uses a wildcard (`repo:octo-org/octo-repo:*`), which is convenient and also lets every workflow in that repository, including pull request runs, assume the role. For a production deploy role I use an exact environment match, and put required reviewers on that environment so the approval gate also guards the role."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "A trust policy for a production deploy role: exact audience and exact subject. The account id is a placeholder.",
          "source": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [\n    {\n      \"Effect\": \"Allow\",\n      \"Principal\": {\n        \"Federated\": \"arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com\"\n      },\n      \"Action\": \"sts:AssumeRoleWithWebIdentity\",\n      \"Condition\": {\n        \"StringEquals\": {\n          \"token.actions.githubusercontent.com:aud\": \"sts.amazonaws.com\",\n          \"token.actions.githubusercontent.com:sub\": \"repo:acme/app:environment:production\"\n        }\n      }\n    }\n  ]\n}"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The workflow side. id-token: write only lets the job request a token; it grants no repository write access. The action is pinned to a commit SHA (tag v4.0.2).",
          "source": "name: deploy\non:\n  push:\n    tags: ['v*']\npermissions:\n  contents: read\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    environment: production\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - uses: aws-actions/configure-aws-credentials@e3dd6a429d7300a6a4c196c26e071d42e0343502 # v4.0.2\n        with:\n          role-to-assume: arn:aws:iam::123456789012:role/gha-deploy-production\n          aws-region: eu-west-1\n      - run: aws sts get-caller-identity"
        },
        {
          "type": "p",
          "text": "The script below makes the claims concrete. It builds an unsigned local token, decodes the payload the way you would when debugging, and evaluates three policies against four kinds of job. It simulates the StringEquals and StringLike semantics; it does not call AWS."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Decode the claims and test them against three trust policies: A exact environment, B exact branch, C wildcard on the organisation.",
          "source": "#!/usr/bin/env python3\n\"\"\"Decode the claims GitHub puts in an OIDC token and test them against a trust policy.\nThe token below is built locally and unsigned: the matching logic mirrors the StringEquals\nand StringLike conditions of an AWS trust policy, it is not a call to AWS.\"\"\"\nimport base64, fnmatch, json\n\nISS = \"token.actions.githubusercontent.com\"\n\ndef make_token(claims):\n    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b\"=\").decode()\n    return f'{enc({\"alg\": \"RS256\"})}.{enc(claims)}.signature-omitted'\n\ndef decode_claims(token):\n    payload = token.split(\".\")[1]\n    return json.loads(base64.urlsafe_b64decode(payload + \"=\" * (-len(payload) % 4)))\n\ndef allowed(policy, claims):\n    cond = policy[\"Condition\"]\n    for key, expected in cond.get(\"StringEquals\", {}).items():\n        if claims[key.removeprefix(ISS + \":\")] != expected: return False\n    for key, pattern in cond.get(\"StringLike\", {}).items():\n        if not fnmatch.fnmatchcase(claims[key.removeprefix(ISS + \":\")], pattern): return False\n    return True\n\ndef policy(sub, op=\"StringEquals\"):\n    return {\"Condition\": {\"StringEquals\": {f\"{ISS}:aud\": \"sts.amazonaws.com\", **({f\"{ISS}:sub\": sub} if op == \"StringEquals\" else {})},\n                          **({\"StringLike\": {f\"{ISS}:sub\": sub}} if op == \"StringLike\" else {})}}\n\ndef claims(sub): return {\"iss\": f\"https://{ISS}\", \"aud\": \"sts.amazonaws.com\", \"sub\": sub}\n\njobs = {\n    \"push to main\":              \"repo:acme/app:ref:refs/heads/main\",\n    \"job with environment: production\": \"repo:acme/app:environment:production\",\n    \"job with environment: staging\":    \"repo:acme/app:environment:staging\",\n    \"other repo, same org, production\": \"repo:acme/blog:environment:production\",\n}\npolicies = {\n    \"A exact: environment production\": policy(\"repo:acme/app:environment:production\"),\n    \"B exact: branch main\":            policy(\"repo:acme/app:ref:refs/heads/main\"),\n    \"C wildcard: repo:acme/*\":         policy(\"repo:acme/*\", \"StringLike\"),\n}\n\ntok = make_token(claims(\"repo:acme/app:environment:production\"))\nprint(\"decoded claims:\", json.dumps(decode_claims(tok), indent=None))\nprint()\nprint(f\"{'':<36}\" + \"\".join(f\"{n[0]:>6}\" for n in policies))\nfor label, sub in jobs.items():\n    row = \"\".join(f\"{'ALLOW' if allowed(p, claims(sub)) else 'deny':>6}\" for p in policies.values())\n    print(f\"{label:<36}{row}\")\nfor n in policies: print(\" \", n)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output (real, local simulation). Policy B denies the production job because its sub is environment-based, which is the classic cause of the not-authorized error. Policy C lets a different repository in the same organisation assume the role.",
          "source": "decoded claims: {\"iss\": \"https://token.actions.githubusercontent.com\", \"aud\": \"sts.amazonaws.com\", \"sub\": \"repo:acme/app:environment:production\"}\n\n                                         A     B     C\npush to main                          deny ALLOW ALLOW\njob with environment: production     ALLOW  deny ALLOW\njob with environment: staging         deny  deny ALLOW\nother repo, same org, production      deny  deny ALLOW\n  A exact: environment production\n  B exact: branch main\n  C wildcard: repo:acme/*"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: not authorized to perform sts:AssumeRoleWithWebIdentity",
          "text": "A job that deployed fine from the main branch starts failing after someone adds `environment: production` to it. Nothing in the role changed. The trust policy still expects `repo:acme/app:ref:refs/heads/main`, but the token's sub is now `repo:acme/app:environment:production`. Fix by changing the role to the exact environment subject (policy A above), not by loosening it to a wildcard. To see real values, decode the token claims in a throwaway debug step without ever printing the token itself, and check the failed AssumeRoleWithWebIdentity event in CloudTrail."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Subject formats can change",
          "text": "GitHub's AWS guide describes an immutable subject claim format for repositories created after a stated date or that opt in, which includes numeric repository identifiers. Read the current page before writing conditions, and test the policy with a real token in a non-production account."
        }
      ]
    },
    {
      "id": "workflow-structure",
      "title": "Reuse, matrices, caching, concurrency, environments and runners",
      "blocks": [
        {
          "type": "p",
          "text": "Thirty repositories with thirty slightly different copies of the same pipeline is a maintenance and security problem, because a fix has to be applied thirty times. GitHub gives you two reuse mechanisms that look similar and are not. A **reusable workflow** (`on: workflow_call`) packages whole jobs, is called at the job level with typed inputs and explicit secrets, and runs on its own runner. A **composite action** packages a list of steps that run inside the caller's job and share its filesystem. Reusable workflows are for pipelines; composite actions are for small repeated setup. Version both and have callers pin to a SHA or a protected tag."
        },
        {
          "type": "p",
          "text": "A **matrix** fans one job out over values such as Node versions or test shards, running them in parallel. Keep it small, because every cell costs runner minutes, and set `fail-fast` on purpose: false when you want the full picture of which versions fail, true when you only need to know that something did. **Caching** should key on a hash of the lockfile so it invalidates exactly when dependencies change, with restore keys as a fallback; a cache is an optimisation, never a source of truth, so the build must be correct on a miss. **Concurrency** groups let you cancel superseded runs: `cancel-in-progress: true` for CI saves minutes when someone pushes again, and `false` for deploys, because cancelling a deploy midway can leave an environment half-updated. A group keeps one running and one pending run, so a newer pending run replaces an older pending one, which is usually what you want for deploys."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A reusable workflow. Actions are pinned to SHAs verified against the upstream tags, permissions are minimal, and the Node version is a typed input.",
          "source": "name: test (reusable)\non:\n  workflow_call:\n    inputs:\n      node-version:\n        type: string\n        required: true\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2\n      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0\n        with:\n          node-version: ${{ inputs.node-version }}\n          cache: npm\n      - run: npm ci && npm test"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The caller: a two-cell matrix, a concurrency group that cancels superseded pull request runs, and a job-level uses.",
          "source": "name: ci\non:\n  pull_request:\n  push:\n    branches: [main]\nconcurrency:\n  group: ci-${{ github.workflow }}-${{ github.head_ref || github.ref }}\n  cancel-in-progress: true\npermissions:\n  contents: read\njobs:\n  test:\n    strategy:\n      fail-fast: false\n      matrix:\n        node: ['20', '22']\n    uses: ./.github/workflows/test-reusable.yml\n    with:\n      node-version: ${{ matrix.node }}"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A release workflow: staging then production with needs, environments for approvals and role scoping, deploys that queue instead of cancelling.",
          "source": "name: release\non:\n  push:\n    tags: ['v*']\nconcurrency:\n  group: deploy-production\n  cancel-in-progress: false\npermissions:\n  contents: read\njobs:\n  staging:\n    runs-on: ubuntu-latest\n    environment: staging\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - run: echo \"deploy the digest built for ${GITHUB_REF_NAME} to staging\"\n  production:\n    needs: staging\n    runs-on: ubuntu-latest\n    environment: production\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - run: echo \"deploy the same digest to production\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Linting all four workflows with actionlint 1.7.12 and then the policy checker from Lab 1. Both pass. act was not available, so none of these workflows were executed; they were checked statically.",
          "source": "$ actionlint ci.yml test-reusable.yml release.yml good.yml; echo \"exit=$?\"\nexit=0\n$ python3 pincheck.py ci.yml test-reusable.yml release.yml\n.github/workflows/ci.yml: ok\n.github/workflows/release.yml: ok\n.github/workflows/test-reusable.yml: ok"
        },
        {
          "type": "p",
          "text": "**Environments** are where promotion and approvals live. A job that declares `environment: production` pauses until the environment's required reviewers approve, and importantly environment secrets and the environment-scoped OIDC subject are only released after approval. Add branch or tag restrictions on deployments and keep environment-specific secrets there instead of at repository level. An approval gate is a control, not a review: put the version, the changes and the staging test results in the job summary so the approver has context. Availability of some protection rules depends on plan and repository visibility, so confirm in your organisation's settings."
        },
        {
          "type": "p",
          "text": "**Self-hosted runners** execute whatever a workflow says on a machine in your network. The risks are specific. A pull request from a fork to a public repository can run arbitrary commands on your hardware. A long-lived runner keeps its filesystem, Docker cache and credentials between jobs, so one bad job can poison the next. And the runner often sits somewhere with network reach you did not intend. The mitigations are to attach runners only to private repositories through runner groups, make them **ephemeral** (one job, then destroyed), isolate them in a subnet with egress control and no broad instance credentials, use OIDC for cloud access, and patch the image regularly. Weigh the cost saving against that burden; hosted runners are often the better trade."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: promotion in the wild",
          "text": "Staging then production with a manual approval on the production environment is the common GitHub-native pattern; Argo Rollouts and Spinnaker implement the same promotion idea with analysis gates instead of people. Whichever you use, promote one digest and make the approver's evidence visible. If your team is under about 10 engineers, I would start with a required reviewer on production and automate more only when approvals become the bottleneck measured in lead time."
        }
      ]
    },
    {
      "id": "canary-analysis",
      "title": "Automated canary analysis with Argo Rollouts",
      "blocks": [
        {
          "type": "p",
          "text": "A manual canary needs a person watching a dashboard and the discipline to act on it. Automated canary analysis replaces that person with a rule. Argo Rollouts swaps a Deployment for a `Rollout` resource whose canary strategy is a list of steps: set the weight to 5%, run an analysis, pause, go to 25%, and so on. Traffic can be split by replica ratio alone, which is only approximate, or exactly through an ingress controller or service mesh integration, which I prefer for small percentages. The automatic decision comes from an **AnalysisTemplate**: it queries a metrics provider such as Prometheus on an interval and compares the result with a `successCondition`."
        },
        {
          "type": "p",
          "text": "The semantics are worth knowing precisely, because they decide how sensitive the gate is. Per the Argo Rollouts documentation, `interval` sets how often a metric is measured, `count` how many measurements run, `successCondition` is an expression evaluated on each measurement (for example `result[0] >= 0.95`), and `failureLimit` is the number of failed measurements tolerated, with a default of 0. When an analysis fails the rollout is aborted, the canary weight returns to zero, and the rollout is marked degraded. An analysis can run as an inline step, which blocks the rollout until the run completes, or in the background across steps."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The judge: error ratio of canary traffic below 1%, measured once a minute five times, with one failure tolerated. The query selects only the canary service so stable traffic does not dilute the signal.",
          "source": "apiVersion: argoproj.io/v1alpha1\nkind: AnalysisTemplate\nmetadata:\n  name: error-ratio\nspec:\n  args:\n    - name: canary-service\n  metrics:\n    - name: error-ratio\n      interval: 1m\n      count: 5\n      failureLimit: 1\n      successCondition: result[0] < 0.01\n      provider:\n        prometheus:\n          address: http://prometheus.monitoring:9090\n          query: |\n            sum(rate(http_requests_total{service=\"{{args.canary-service}}\",status=~\"5..\"}[2m]))\n            /\n            sum(rate(http_requests_total{service=\"{{args.canary-service}}\"}[2m]))"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The rollout that uses it. The image digest is a placeholder; the analysis step is an inline step in the format the documentation shows. Both files parse as YAML; they were not applied to a cluster.",
          "source": "apiVersion: argoproj.io/v1alpha1\nkind: Rollout\nmetadata:\n  name: api\nspec:\n  replicas: 20\n  revisionHistoryLimit: 5\n  selector:\n    matchLabels: { app: api }\n  template:\n    metadata:\n      labels: { app: api }\n    spec:\n      containers:\n        - name: api\n          image: ghcr.io/acme/api@sha256:0000000000000000000000000000000000000000000000000000000000000000\n  strategy:\n    canary:\n      canaryService: api-canary\n      stableService: api-stable\n      steps:\n        - setWeight: 5\n        - analysis:\n            templates:\n              - templateName: error-ratio\n            args:\n              - name: canary-service\n                value: api-canary\n        - setWeight: 25\n        - pause: {duration: 5m}\n        - setWeight: 50\n        - pause: {duration: 5m}"
        },
        {
          "type": "p",
          "text": "Three practical points. Choose the threshold from your SLO, not from a guess: if the SLO allows 1% errors over the window, a canary that exceeds 1% is already spending the budget. Make sure the step sees enough traffic to be statistically meaningful; at 5% of 400 requests per second the canary sees 20 requests per second, but a service at 4 requests per second sees 0.2 and one failure means 100% errors, which is why low-traffic services need longer steps or synthetic load. And test the abort path deliberately by shipping a version that returns errors, then measure how long the rollback takes. The controller below implements the same decision logic in Python so you can watch it decide; Lab 3 runs it against a good and a bad release."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A 50-line progressive delivery controller: weight steps, a metric per measurement, a failureLimit, and an abort that sets the weight to zero.",
          "source": "#!/usr/bin/env python3\n\"\"\"A progressive-delivery controller in 80 lines: weights, metric analysis, failureLimit, abort.\nSemantics follow Argo Rollouts: a measurement fails when successCondition is false, and the\nanalysis fails when failed measurements exceed failureLimit (default 0).\"\"\"\nimport os, random, sys\n\nSTEPS = [5, 25, 50, 100]          # canary weight in percent\nMEASUREMENTS_PER_STEP = 5         # one per minute in a real AnalysisTemplate\nFAILURE_LIMIT = 1                 # tolerate one bad measurement per step\nSLO_ERROR_RATIO = 0.01            # successCondition: error ratio < 1%\nRPS = int(os.environ.get('RPS', 400))   # total requests per second across stable + canary\n\ndef measure(weight, canary_error_rate, rng):\n    \"\"\"Error ratio of CANARY traffic only; stable traffic would dilute the signal.\"\"\"\n    n = max(1, int(RPS * weight / 100 * 10))               # requests in a 10 s window\n    errors = sum(rng.random() < canary_error_rate for _ in range(n))\n    return errors / n, n\n\ndef run(canary_error_rate, seed=7):\n    rng = random.Random(seed)\n    for weight in STEPS:\n        failed = 0\n        for m in range(1, MEASUREMENTS_PER_STEP + 1):\n            ratio, n = measure(weight, canary_error_rate, rng)\n            ok = ratio < SLO_ERROR_RATIO\n            failed += not ok\n            print(f\"  weight {weight:>3}%  m{m}  n={n:>5}  error_ratio={ratio:.4f}  {'ok' if ok else 'FAIL'}\")\n            if failed > FAILURE_LIMIT:\n                print(f\"ABORT at {weight}%: {failed} failed > failureLimit {FAILURE_LIMIT}; weight -> 0, stable keeps serving\")\n                return \"aborted\"\n        print(f\"step {weight}% passed\")\n    print(\"PROMOTED: canary is now stable\")\n    return \"promoted\"\n\nif __name__ == \"__main__\":\n    rate = float(sys.argv[1]) if len(sys.argv) > 1 else 0.001\n    print(f\"canary true error rate = {rate:.3%}, SLO < {SLO_ERROR_RATIO:.0%}\")\n    sys.exit(0 if run(rate) == \"promoted\" else 2)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of `python3 canary.py 0.001` (a canary with a 0.1% true error rate), first lines. The seed is fixed so the run reproduces.",
          "source": "canary true error rate = 0.100%, SLO < 1%\n  weight   5%  m1  n=  200  error_ratio=0.0050  ok\n  weight   5%  m2  n=  200  error_ratio=0.0000  ok\n  weight   5%  m3  n=  200  error_ratio=0.0000  ok\n  weight   5%  m4  n=  200  error_ratio=0.0050  ok\n  weight   5%  m5  n=  200  error_ratio=0.0000  ok\nstep 5% passed\n  weight  25%  m1  n= 1000  error_ratio=0.0000  ok"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of `python3 canary.py 0.05` (5% true error rate). It aborts at the first step after two failed measurements, with only 5% of traffic exposed.",
          "source": "canary true error rate = 5.000%, SLO < 1%\n  weight   5%  m1  n=  200  error_ratio=0.0550  FAIL\n  weight   5%  m2  n=  200  error_ratio=0.0400  FAIL\nABORT at 5%: 2 failed > failureLimit 1; weight -> 0, stable keeps serving"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: GitOps and the abort",
          "text": "The cluster is managed by Argo CD from Git, Git declares image v2, the analysis fails and the Rollout aborts back to stable. Now Git is ahead of the cluster on purpose. If you fix it by editing the cluster, auto-sync or self-heal may reapply the bad version. The correct response is a Git revert (or a fix-forward commit) so the declared state matches what you want running, plus a loud signal: a notification to the team and a failed status on the commit, not a silent rollback. Keep the failed analysis result as postmortem evidence and ask whether the threshold was right."
        }
      ]
    },
    {
      "id": "rollback-triage",
      "title": "Ten minutes after a deploy: roll back or roll forward",
      "blocks": [
        {
          "type": "p",
          "text": "The pager fires and checkout errors started minutes after a release. Order matters more than cleverness. **Mitigate first, diagnose second.** The cheapest question is what changed near the start of the problem: deploys, but also feature flag flips, configuration changes and dependency updates. Put those events on the same timeline as the error graph. If one lines up, it is the prime suspect, and the mitigation is chosen in order of speed and safety: turn off the flag if the change was behind one, roll back the deploy, and only then consider a fix-forward, which needs a diagnosis, a review and a full pipeline run while users are failing."
        },
        {
          "type": "p",
          "text": "Rollback is the default because it returns to a known-good state in minutes. Roll forward only when rollback is unsafe: the release included a destructive migration or a data format the old version cannot read, or the previous version has its own known bug. That is the reason backward compatibility is a release gate. While one person mitigates, someone else posts status and keeps a timeline. After the rollback, confirm recovery on the service level indicator, not on the deploy tool saying done, and only then start root cause analysis."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A timeline correlator. The nearest change is not automatically the culprit, so the output lists everything in the window and leaves the judgement to the responder.",
          "source": "#!/usr/bin/env python3\n\"\"\"Which change landed just before the error rate left its baseline: deploys, flags or config.\"\"\"\nfrom datetime import datetime as dt\n\nCHANGES = [\n    (\"14:02\", \"deploy\",  \"api v2026.12.1 (checkout refactor)\"),\n    (\"14:19\", \"flag\",    \"new-search-ranking 10% -> 50%\"),\n    (\"14:31\", \"config\",  \"payments-timeout 3s -> 10s\"),\n    (\"14:33\", \"deploy\",  \"web v881 (copy change)\"),\n]\nERROR_PCT = {  # minute -> checkout 5xx percent\n    \"14:25\": 0.2, \"14:30\": 0.2, \"14:32\": 0.3, \"14:34\": 0.4, \"14:36\": 4.8, \"14:38\": 9.5,\n}\nBASELINE, THRESHOLD = 0.3, 5 * 0.3\nt = lambda s: dt.strptime(s, \"%H:%M\")\n\nbreach = next(m for m, v in ERROR_PCT.items() if v > THRESHOLD)\nprint(f\"baseline {BASELINE}%, breach threshold {THRESHOLD:.1f}%, first breach at {breach} ({ERROR_PCT[breach]}%)\")\nprint(\"changes in the 30 minutes before the breach, nearest first:\")\nfor when, kind, what in sorted(CHANGES, key=lambda c: abs((t(breach) - t(c[0])).total_seconds())):\n    gap = int((t(breach) - t(when)).total_seconds() // 60)\n    if 0 <= gap <= 30:\n        print(f\"  {when}  {kind:<7} {gap:>2} min before  {what}\")\nprint(\"\\nmitigation order: flag off > roll back deploy > roll forward. Suspect the nearest change that touches the failing path.\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. The copy change is nearest to the breach, but the payments timeout configuration change touches the failing path and is the suspect; the flag flip is a candidate to turn off first because it is the cheapest to reverse.",
          "source": "baseline 0.3%, breach threshold 1.5%, first breach at 14:36 (4.8%)\nchanges in the 30 minutes before the breach, nearest first:\n  14:33  deploy   3 min before  web v881 (copy change)\n  14:31  config   5 min before  payments-timeout 3s -> 10s\n  14:19  flag    17 min before  new-search-ranking 10% -> 50%\n\nmitigation order: flag off > roll back deploy > roll forward. Suspect the nearest change that touches the failing path."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The Kubernetes and Helm rollback commands. Not run (no cluster in this environment). rollout undo depends on retained ReplicaSet history, so revisionHistoryLimit must not be 0. With Argo CD automated sync and self-heal, undoing on the cluster is reverted; revert the commit in Git instead.",
          "source": "kubectl rollout history deployment/api\nkubectl rollout undo deployment/api            # previous revision\nkubectl rollout undo deployment/api --to-revision=3\nkubectl rollout status deployment/api --timeout=5m\nhelm rollback payments 14 --wait                # Helm: back to release revision 14\ngit revert --no-edit <bad-commit> && git push   # GitOps: the rollback is a commit"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: what the platform documents",
          "text": "The Kubernetes Deployment documentation describes `kubectl rollout undo` returning to the previous revision or a chosen one with `--to-revision`, with `kubectl rollout status` blocking until completion and exiting non-zero if the Deployment exceeds `progressDeadlineSeconds` (default 600). Use that exit code in a pipeline: a deploy job that does not wait for rollout status reports success on a rollout that is still failing."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Do not skip the follow-up",
          "text": "A rollback ends the incident, not the problem. Quarantine the bad build so it is not redeployed by an automatic promotion, record the timeline, and write down which detection was slow. A change that needed a human to notice is a gap in the canary analysis or alerts."
        }
      ]
    },
    {
      "id": "signing-provenance",
      "title": "Signing images and verifying provenance before deploy",
      "blocks": [
        {
          "type": "p",
          "text": "A digest tells you an image has not changed since it was built. It does not tell you who built it or from which repository. If someone with registry write access pushes a malicious image, that image has a perfectly valid digest. **Signing** adds the missing statement: this digest was produced by this identity. With Sigstore's cosign in keyless mode, the CI job's OIDC token is exchanged for a short-lived certificate bound to the workflow identity, the signature is recorded in a transparency log, and no long-lived signing key exists to steal. You sign the **digest**, not a tag, because a tag can move between the build and the signing step."
        },
        {
          "type": "p",
          "text": "Alongside the signature you attach **attestations**: an SBOM listing the components, and a provenance statement (for example in the SLSA provenance format) recording the repository, commit and workflow that built the artifact. Signing proves nothing until something checks it, so verification must be enforced where it matters: an admission policy in the cluster (Kyverno or the Sigstore policy controller are two options) that rejects images without a valid signature from the expected identity. The detail teams get wrong is the **identity pin**. Anyone can obtain a valid keyless signature for their own identity, so the policy must name the exact certificate identity and OIDC issuer you trust, not merely require that a signature exists. The Sigstore documentation shows `--certificate-identity` and `--certificate-oidc-issuer` for keyless verification; cosign also offers a regular-expression variant of the identity flag, which I did not find on the page that was read, so check `cosign verify --help` for your version. If you use a pattern, anchor it, as the next script shows."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "How much a loose identity pattern lets through. Identities are workflow references in the form used by GitHub keyless certificates; the repositories are invented.",
          "source": "#!/usr/bin/env python3\n\"\"\"Why the certificate identity pattern in a verify policy must be exact.\nThe identity of a keyless signature is the workflow reference, for example\nhttps://github.com/ORG/REPO/.github/workflows/release.yml@refs/tags/v1.2.0\"\"\"\nimport re\n\nCANDIDATES = {\n    \"our release workflow, tag\":   \"https://github.com/acme/api/.github/workflows/release.yml@refs/tags/v1.2.0\",\n    \"our release workflow, main\":  \"https://github.com/acme/api/.github/workflows/release.yml@refs/heads/main\",\n    \"our CI workflow\":             \"https://github.com/acme/api/.github/workflows/ci.yml@refs/heads/main\",\n    \"attacker repo, same name\":    \"https://github.com/acme/api-fork/.github/workflows/release.yml@refs/heads/main\",\n    \"attacker org lookalike\":      \"https://github.com/acme-evil/api/.github/workflows/release.yml@refs/heads/main\",\n}\nPATTERNS = {\n    \"loose  : github.com/acme/\":                    r\"^https://github\\.com/acme.*\",\n    \"sloppy : no end anchor on the repo\":           r\"^https://github\\.com/acme/api\",\n    \"tight  : exact workflow, tags only\":           r\"^https://github\\.com/acme/api/\\.github/workflows/release\\.yml@refs/tags/v[0-9]+\\.[0-9]+\\.[0-9]+$\",\n}\nprint(f\"{'candidate':<30}\" + \"\".join(f\"{p.split(':')[0].strip():>8}\" for p in PATTERNS))\nfor name, ident in CANDIDATES.items():\n    print(f\"{name:<30}\" + \"\".join(f\"{'PASS' if re.search(p, ident) else '-':>8}\" for p in PATTERNS.values()))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output (real, local). The loose pattern accepts an attacker repository whose name starts the same, the sloppy pattern without an end anchor accepts acme/api-fork, and only the exact pattern accepts the tagged release workflow alone.",
          "source": "candidate                        loose  sloppy   tight\nour release workflow, tag         PASS    PASS    PASS\nour release workflow, main        PASS    PASS       -\nour CI workflow                   PASS    PASS       -\nattacker repo, same name          PASS    PASS       -\nattacker org lookalike            PASS       -       -"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Sign by digest and verify with a pinned identity. Not run: it needs a registry, a real OIDC identity and cosign, none of which were available. Check the flags against `cosign --help` for your installed version.",
          "source": "# in the release workflow, after the push step has produced $DIGEST\ncosign sign --yes ghcr.io/acme/api@$DIGEST\n\n# in the admission policy or a verification step\ncosign verify ghcr.io/acme/api@$DIGEST \\\n  --certificate-identity \"https://github.com/acme/api/.github/workflows/release.yml@refs/tags/v1.2.0\" \\\n  --certificate-oidc-issuer https://token.actions.githubusercontent.com"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "What signing does not do",
          "text": "A signature proves origin and integrity, not that the code is safe. Keep vulnerability scanning. Roll admission enforcement out in audit mode first, with a break-glass path, because enforcing on day one will block legitimate system images and your own emergency fixes."
        }
      ]
    },
    {
      "id": "dora-metrics",
      "title": "Measuring delivery: DORA metrics from your own deploy log",
      "blocks": [
        {
          "type": "p",
          "text": "You cannot tell whether the release process is improving without measuring it, and the most widely used framework is the DORA research programme. Its current guidance on dora.dev defines five software delivery performance metrics in two groups. **Throughput**: change lead time (commit to running in production), deployment frequency, and failed deployment recovery time. **Instability**: change fail rate (the share of deployments needing immediate intervention such as a rollback or hotfix) and deployment rework rate (the share of deployments that are unplanned and result from a production incident). Older material, and many scorecards, still use four keys with mean time to restore in place of the last two; check which model a dashboard follows before you compare numbers."
        },
        {
          "type": "p",
          "text": "The headline finding of the research is that speed and stability are not a trade-off: teams that do well on one tend to do well on the other, because they ship small changes often. To improve the numbers, attack batch size first. Smaller changes, trunk-based development and flags raise frequency and cut lead time. A fast, trusted pipeline cuts lead time and failure rate. Progressive delivery with automatic rollback limits blast radius and recovery time. Measure from systems of record (the deploy tool, the incident tracker), not surveys, use medians and percentiles instead of means because outliers hide in averages, and do not turn the numbers into targets for ranking people: once a metric is a target, people split deploys or avoid declaring incidents."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Eight deployments with commit time, deploy time, whether the deploy failed and when service was restored. The data is invented for the exercise.",
          "source": "id,committed,deployed,failed,restored\nd1,2026-12-01T09:00,2026-12-01T15:00,0,\nd2,2026-12-02T10:00,2026-12-03T11:00,1,2026-12-03T11:40\nd3,2026-12-03T14:00,2026-12-04T10:00,0,\nd4,2026-12-07T09:30,2026-12-08T16:00,0,\nd5,2026-12-08T11:00,2026-12-09T12:30,1,2026-12-09T14:30\nd6,2026-12-09T08:00,2026-12-09T17:00,0,\nd7,2026-12-10T13:00,2026-12-11T09:00,0,\nd8,2026-12-11T10:00,2026-12-14T10:00,0,"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The calculation. Lead time is deploy minus commit, recovery is restored minus deployed for failed deployments.",
          "source": "#!/usr/bin/env python3\nimport csv, statistics\nfrom datetime import datetime\n\nrows = list(csv.DictReader(open(\"deploys.csv\")))\nT = lambda s: datetime.fromisoformat(s)\nlead_h = [(T(r[\"deployed\"]) - T(r[\"committed\"])).total_seconds() / 3600 for r in rows]\ndays = (T(rows[-1][\"deployed\"]) - T(rows[0][\"deployed\"])).days or 1\nfailed = [r for r in rows if r[\"failed\"] == \"1\"]\nrecovery_min = [(T(r[\"restored\"]) - T(r[\"deployed\"])).total_seconds() / 60 for r in failed]\n\nprint(f\"deployments            : {len(rows)} in {days} days = {len(rows)/days:.2f} per day\")\nprint(f\"lead time median       : {statistics.median(lead_h):.1f} h\")\nprint(f\"lead time p90          : {statistics.quantiles(lead_h, n=10)[-1]:.1f} h\")\nprint(f\"change fail rate       : {len(failed)}/{len(rows)} = {len(failed)/len(rows):.0%}\")\nprint(f\"failed deploy recovery : median {statistics.median(recovery_min):.0f} min over {len(failed)} failures\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output (real). Arithmetic check: 2 failures in 8 deployments is 25%, and the recovery times of 40 and 120 minutes have a median of 80. The p90 of 76.2 hours is driven by the one change that sat over a weekend, which is what a mean would hide.",
          "source": "deployments            : 8 in 12 days = 0.67 per day\nlead time median       : 22.5 h\nlead time p90          : 76.2 h\nchange fail rate       : 2/8 = 25%\nfailed deploy recovery : median 80 min over 2 failures"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: where did the 12 days go",
          "text": "Lead time is 12 days. Do not guess: break it into timestamped stages from the tools. First commit to pull request opened, wait for first review, review to approval, approval to merge, merge to staging, staging to production. In most teams the biggest slice is waiting, not working: review queues, flaky reruns, a weekly release train. Fix the biggest queue first (small pull requests get reviewed faster; quarantine flakes; replace the train with continuous deployment behind flags), change one bottleneck at a time, and watch change fail rate alongside so you do not buy speed with instability."
        }
      ]
    },
    {
      "id": "lab-1-workflow-lint",
      "title": "Lab 1: Lint and harden a GitHub Actions workflow",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: take the vulnerable workflow from the Actions security section, make a linter and a policy checker complain about it, fix every finding, and watch both go quiet. You will see which problems a linter catches (script injection) and which it does not (pinning, token scope, cancelling deploys), and why you need both kinds of check."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 logistics",
          "text": "Time: 20 to 30 minutes. Prerequisites: Go 1.22 or newer (or the actionlint binary from its releases page), Python 3 with PyYAML, a scratch directory. No GitHub account is needed; nothing is executed by GitHub. act was not available when this guide was written, so the workflows are checked statically and never run."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory `lab1/.github/workflows` and put `bad.yml` and `deploy-bad.yml` in it (listed in the Actions security section and below).",
            "Install actionlint with the command below and run it on both files.",
            "Save `pincheck.py` next to the workflows and run it. Compare which findings each tool produced.",
            "Fix `bad.yml`: switch the trigger to `pull_request`, add a top-level `permissions: contents: read`, pin both actions to full SHAs, and move the title into an `env:` variable.",
            "Fix `deploy-bad.yml`: set `cancel-in-progress: false` and add a permissions block.",
            "Re-run both tools until they print nothing and report `ok`.",
            "Add a Dependabot config so the SHA pins keep getting reviewed updates."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "deploy-bad.yml: a deploy that a second merge can cancel midway.",
          "source": "name: deploy-prod\non:\n  push:\n    branches: [main]\nconcurrency:\n  group: deploy-prod\n  cancel-in-progress: true\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    environment: production\n    steps:\n      - run: ./scripts/deploy.sh"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "pincheck.py: the policy checks actionlint does not make. PyYAML reads the bare key `on` as the boolean True, which the script handles.",
          "source": "#!/usr/bin/env python3\n\"\"\"Policy checks that actionlint does not make: pins, token scope, privileged triggers, deploy cancellation.\"\"\"\nimport re, sys, glob, yaml\n\nSHA = re.compile(r\"^[0-9a-f]{40}$\")\n\ndef triggers(doc):\n    on = doc.get(True, doc.get(\"on\"))          # PyYAML parses the bare key `on` as boolean True\n    if isinstance(on, str): return {on}\n    if isinstance(on, list): return set(on)\n    return set(on or {})\n\ndef check(path):\n    doc = yaml.safe_load(open(path))\n    problems = []\n    if \"permissions\" not in doc:\n        problems.append(\"no top-level permissions block (token falls back to the repository default)\")\n    privileged = \"pull_request_target\" in triggers(doc)\n    conc = doc.get(\"concurrency\") or {}\n    for name, job in doc.get(\"jobs\", {}).items():\n        if \"permissions\" not in job and \"permissions\" not in doc:\n            problems.append(f\"job {name}: no permissions\")\n        deploys = job.get(\"environment\") or \"deploy\" in name\n        if deploys and conc.get(\"cancel-in-progress\") is True:\n            problems.append(f\"job {name}: cancel-in-progress true on a deploy can kill it midway\")\n        for i, step in enumerate(job.get(\"steps\", [])):\n            uses = step.get(\"uses\")\n            if uses and not uses.startswith(\"./\"):\n                ref = uses.split(\"@\", 1)[1] if \"@\" in uses else \"\"\n                if not SHA.match(ref):\n                    problems.append(f\"job {name} step {i}: {uses} is not pinned to a 40-character SHA\")\n            if privileged and uses and uses.startswith(\"actions/checkout\"):\n                if \"head\" in str(step.get(\"with\", {}).get(\"ref\", \"\")):\n                    problems.append(f\"job {name} step {i}: pull_request_target checks out the PR head (runs fork code with secrets)\")\n    return problems\n\nbad = 0\nfor path in sorted(sys.argv[1:] or glob.glob(\".github/workflows/*.yml\")):\n    problems = check(path)\n    print(f\"{path}: {'ok' if not problems else str(len(problems)) + ' problem(s)'}\")\n    for pr in problems: print(\"   -\", pr)\n    bad += bool(problems)\nsys.exit(1 if bad else 0)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Commands for steps 2, 3 and 6. The tag v1.7.12 is the version used for the output below.",
          "source": "GOBIN=$PWD/bin go install github.com/rhysd/actionlint/cmd/actionlint@v1.7.12\n./bin/actionlint .github/workflows/*.yml\npython3 pincheck.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output of actionlint on the three files. It reports only the script injection; the unpinned actions, the missing permissions, the PR-head checkout and the cancelling deploy are invisible to it.",
          "source": ".github/workflows/bad.yml:13:35: \"github.event.pull_request.title\" is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable. see https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks for more details [expression]\n   |\n13 |       - run: echo \"Thanks for ${{ github.event.pull_request.title }}\"\n   |                                   ^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of pincheck.py on the same files. good.yml, the fixed version, is clean.",
          "source": ".github/workflows/bad.yml: 5 problem(s)\n   - no top-level permissions block (token falls back to the repository default)\n   - job greet: no permissions\n   - job greet step 0: actions/checkout@v4 is not pinned to a 40-character SHA\n   - job greet step 0: pull_request_target checks out the PR head (runs fork code with secrets)\n   - job greet step 1: third-party/setup-tool@main is not pinned to a 40-character SHA\n.github/workflows/deploy-bad.yml: 3 problem(s)\n   - no top-level permissions block (token falls back to the repository default)\n   - job deploy: no permissions\n   - job deploy: cancel-in-progress true on a deploy can kill it midway\n.github/workflows/good.yml: ok"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The fixed bad.yml (saved as good.yml). The checkout SHA was verified against the upstream v4.2.2 tag with the GitHub API.",
          "source": "name: greet\non:\n  pull_request:\n    types: [opened]\npermissions:\n  contents: read\njobs:\n  greet:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2\n      - env:\n          TITLE: ${{ github.event.pull_request.title }}\n        run: echo \"Thanks for $TITLE\"\n      - run: npm ci && npm test"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Dependabot configuration for step 7. As of current Dependabot behaviour it reads SHA pins with a trailing version comment and proposes updates for them; confirm in your repository after the first run.",
          "source": "version: 2\nupdates:\n  - package-ecosystem: \"github-actions\"\n    directory: \"/\"\n    schedule:\n      interval: weekly"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose",
          "text": "Put the unsafe line back: in good.yml change the run step to `run: echo \"Thanks for ${{ github.event.pull_request.title }}\"` and rerun actionlint. Symptom: it reports the title as potentially untrusted at that line and column. Cause: the expression is spliced into the script text before the shell runs, as the inject.sh simulation showed. Fix: move it to an `env:` entry and use `$TITLE`. Then change `actions/checkout@11bd...` to `@v4` and rerun pincheck: actionlint stays silent but pincheck flags the missing SHA, which is why the second tool exists."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "rm -r lab1"
        }
      ]
    },
    {
      "id": "lab-2-semver-release",
      "title": "Lab 2: Cut a release from commit history",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: build the core of release-please in 60 lines. A script reads Conventional Commits since the last tag, picks the next semantic version, writes a changelog section and tags the release. You will watch a fix produce a patch, a feature produce a minor and a breaking change produce a major, then see what a badly formatted commit does."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 logistics",
          "text": "Time: 15 to 25 minutes. Prerequisites: git and Python 3. Everything happens in a throwaway repository with empty commits, so nothing real is touched. The commit hashes in your output will differ from the ones below."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create `lab2/` and save `release.py` and `setup.sh` there.",
            "Run `bash setup.sh` to create a repository with one tagged release (v1.4.2), a fix, a docs commit and a commit that is not in the convention.",
            "From inside the repository, run `python3 ../release.py`. Expect a patch bump.",
            "Add a `feat(checkout)` commit and run it again. Expect a minor bump that also carries the fix.",
            "Add a commit with a `!` and a `BREAKING CHANGE:` footer and run it with `--tag`. Expect a major bump and a tag.",
            "Run `git tag --list` and open the changelog text in the output."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "release.py: parse the header with a regex, treat ! or a BREAKING CHANGE footer as major, feat as minor, fix as patch, and ignore everything else.",
          "source": "#!/usr/bin/env python3\n\"\"\"Compute the next semantic version from Conventional Commits and write a changelog entry.\"\"\"\nimport re, subprocess, sys, datetime\n\nHEADER = re.compile(r\"^(?P<type>[a-z]+)(?:\\((?P<scope>[^)]+)\\))?(?P<bang>!)?: (?P<desc>.+)$\")\n\ndef git(*args):\n    return subprocess.run([\"git\", *args], check=True, capture_output=True, text=True).stdout.strip()\n\ndef last_tag():\n    try:\n        return git(\"describe\", \"--tags\", \"--abbrev=0\", \"--match\", \"v[0-9]*\")\n    except subprocess.CalledProcessError:\n        return None\n\ndef commits_since(tag):\n    rng = f\"{tag}..HEAD\" if tag else \"HEAD\"\n    raw = git(\"log\", rng, \"--format=%H%x1f%B%x1e\")\n    for chunk in filter(None, (c.strip() for c in raw.split(\"\\x1e\"))):\n        sha, _, body = chunk.partition(\"\\x1f\")\n        yield sha[:7], body.strip()\n\ndef classify(body):\n    header, *rest = body.splitlines()\n    m = HEADER.match(header)\n    if not m:\n        return None\n    breaking = bool(m[\"bang\"]) or any(l.startswith((\"BREAKING CHANGE:\", \"BREAKING-CHANGE:\")) for l in rest)\n    return m[\"type\"], m[\"scope\"], m[\"desc\"], breaking\n\ndef bump(version, level):\n    major, minor, patch = map(int, version.split(\".\"))\n    return {\"major\": f\"{major+1}.0.0\", \"minor\": f\"{major}.{minor+1}.0\", \"patch\": f\"{major}.{minor}.{patch+1}\"}[level]\n\ntag = last_tag()\ncurrent = tag.lstrip(\"v\") if tag else \"0.0.0\"\nlevel, notes, ignored = None, {\"breaking\": [], \"feat\": [], \"fix\": []}, []\nrank = {None: 0, \"patch\": 1, \"minor\": 2, \"major\": 3}\n\nfor sha, body in commits_since(tag):\n    parsed = classify(body)\n    if not parsed:\n        ignored.append(body.splitlines()[0]); continue\n    kind, scope, desc, breaking = parsed\n    entry = f\"{desc} ({sha})\" if not scope else f\"**{scope}:** {desc} ({sha})\"\n    if breaking:\n        notes[\"breaking\"].append(entry); new = \"major\"\n    elif kind == \"feat\":\n        notes[\"feat\"].append(entry); new = \"minor\"\n    elif kind == \"fix\":\n        notes[\"fix\"].append(entry); new = \"patch\"\n    else:\n        continue                                  # chore, docs, ci, test: no release on their own\n    if rank[new] > rank[level]:\n        level = new\n\nif level is None:\n    print(f\"{tag or 'no tag'}: nothing releasable\"); sys.exit(0)\n\nnxt = bump(current, level)\nlines = [f\"## {nxt} ({datetime.date.today()})\", \"\"]\nfor title, key in ((\"Breaking changes\", \"breaking\"), (\"Features\", \"feat\"), (\"Fixes\", \"fix\")):\n    if notes[key]:\n        lines += [f\"### {title}\"] + [f\"- {e}\" for e in notes[key]] + [\"\"]\nprint(f\"{tag or '(none)'} -> v{nxt}  (bump: {level})\")\nprint(\"\\n\".join(lines))\nif ignored:\n    print(\"ignored, not Conventional Commits:\", ignored)\nif \"--tag\" in sys.argv:\n    git(\"tag\", \"-a\", f\"v{nxt}\", \"-m\", f\"v{nxt}\")\n    print(f\"created tag v{nxt}\")"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "setup.sh: a throwaway repository with one release tag and three commits after it.",
          "source": "set -e\nmkdir demo && cd demo\ngit init -q -b main . && git config user.email lab@example.com && git config user.name Lab\nc() { git commit -q --allow-empty -m \"$1\"; }\nc \"feat: initial service\"; git tag -a v1.4.2 -m v1.4.2\nc \"fix(api): return 404 for unknown order\"\nc \"docs: update readme\"\nc \"update stuff\""
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 3 to 5 in order.",
          "source": "mkdir demo-run && cd demo-run && cp ../release.py . && bash ../setup.sh && cd demo\npython3 ../release.py\ngit commit -q --allow-empty -m \"feat(checkout): add apple pay\"\npython3 ../release.py | head -1\ngit commit -q --allow-empty -m \"refactor(api)!: drop total_cents from the orders response\" -m \"BREAKING CHANGE: clients must read amount.cents\"\npython3 ../release.py --tag\ngit tag --list"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output of the first run: one fix is releasable, so the patch is bumped. The docs commit is ignored by design, and the free-text commit is reported as not following the convention.",
          "source": "v1.4.2 -> v1.4.3  (bump: patch)\n## 1.4.3 (2026-12-20)\n\n### Fixes\n- **api:** return 404 for unknown order (d1960ed)\n\nignored, not Conventional Commits: ['update stuff']"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Second run, first line only, after the feat commit.",
          "source": "v1.4.2 -> v1.5.0  (bump: minor)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Third run with --tag, then the tag list. The breaking change dominates the bump, and the changelog groups entries.",
          "source": "v1.4.2 -> v2.0.0  (bump: major)\n## 2.0.0 (2026-12-20)\n\n### Breaking changes\n- **api:** drop total_cents from the orders response (8ba8263)\n\n### Features\n- **checkout:** add apple pay (c1cb1fe)\n\n### Fixes\n- **api:** return 404 for unknown order (d1960ed)\n\nignored, not Conventional Commits: ['update stuff']\ncreated tag v2.0.0"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Debug this: the fix that never shipped",
          "text": "A teammate commits `Fix: handle null email` and nobody can understand why no release is proposed. Reproduce it: add that commit and run the script. Symptom: `v2.0.0: nothing releasable`. Cause: the header pattern requires a lowercase type, so `Fix:` is not parsed and the commit counts as free text. Real output is below, followed by the corrected commit message. The fix in practice is a commit-message or PR-title lint in CI, so the mistake is caught before merge, not after the release run says nothing."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output: the capitalised commit produces nothing, the lowercase one produces a patch.",
          "source": "v2.0.0: nothing releasable"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "After adding `fix: handle null email`.",
          "source": "v2.0.0 -> v2.0.1  (bump: patch)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd ../.. && rm -r demo-run"
        }
      ]
    },
    {
      "id": "lab-3-canary-controller",
      "title": "Lab 3: Run a canary controller and tune its gate",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: use the progressive delivery controller to see a healthy release promote, a bad release abort at 5% of traffic, and a healthy release get aborted by noise when the threshold sits too close to the true error rate. This is the failure that makes teams switch automated gates off."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 logistics",
          "text": "Time: 15 to 20 minutes. Prerequisites: Python 3. No cluster needed: the controller simulates the Argo Rollouts decision logic (weights, interval measurements, failureLimit, abort) and is not Argo itself. The real analysis templates were only checked as YAML."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save `canary.py` from the Argo Rollouts section into `lab3/`.",
            "Run it with a healthy canary: `python3 canary.py 0.001`. Count the steps.",
            "Run it with a bad canary: `python3 canary.py 0.05`. Note the weight at which it aborts and what share of users saw the bad version.",
            "Run the borderline case, 1.5% true errors against a 1% SLO: `python3 canary.py 0.015`.",
            "Save `flapcheck.py` and run it. It repeats healthy releases across 300 random seeds at three true error rates, all below the SLO.",
            "Change `FAILURE_LIMIT` to 2 and run flapcheck again. Then set the SLO constant to 0.02 and run it once more."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 2 to 5.",
          "source": "python3 canary.py 0.001 | tail -3\npython3 canary.py 0.05\npython3 canary.py 0.015\npython3 flapcheck.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation for step 3: the bad canary is stopped after two failed measurements at the 5% step, so at most 5% of requests were exposed. The roughly 5% error ratios in the log are the true 5% rate showing through.",
          "source": "canary true error rate = 5.000%, SLO < 1%\n  weight   5%  m1  n=  200  error_ratio=0.0550  FAIL\n  weight   5%  m2  n=  200  error_ratio=0.0400  FAIL\nABORT at 5%: 2 failed > failureLimit 1; weight -> 0, stable keeps serving"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Step 4: a 1.5% regression, just over the SLO, is also caught at 5%.",
          "source": "canary true error rate = 1.500%, SLO < 1%\n  weight   5%  m1  n=  200  error_ratio=0.0100  FAIL\n  weight   5%  m2  n=  200  error_ratio=0.0100  FAIL\nABORT at 5%: 2 failed > failureLimit 1; weight -> 0, stable keeps serving"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "flapcheck.py: how often healthy releases are falsely aborted. canary.run returns promoted or aborted.",
          "source": "\"\"\"How often is a HEALTHY canary (true error rate below the 1% SLO) aborted by sampling noise.\"\"\"\nimport contextlib, io, canary\n\nprint(\"true error rate   aborted of 300 healthy releases\")\nfor rate in (0.001, 0.003, 0.005):\n    aborted = 0\n    for seed in range(300):\n        with contextlib.redirect_stdout(io.StringIO()):\n            aborted += canary.run(rate, seed=seed) == \"aborted\"\n    print(f\"{rate:>14.1%}   {aborted:>3} ({aborted/3:.0f}%)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of step 5. A canary whose true error rate is 0.5% (healthy, half the SLO) is aborted 41% of the time, because with about 200 requests per measurement the observed ratio often reaches 1%.",
          "source": "true error rate   aborted of 300 healthy releases\n          0.1%     4 (1%)\n          0.3%    40 (13%)\n          0.5%   123 (41%)"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: the gate that cries wolf",
          "text": "The symptom is a rollout dashboard full of aborts on releases whose code is fine, and a team that responds by raising failureLimit to infinity or switching analysis off. The cause visible in the output is statistical: the threshold is too close to the true rate and each measurement samples too few requests. Fixes, in order of preference: lengthen the window or the number of requests per measurement, leave real margin between normal behaviour and the threshold, raise failureLimit by one with a justification, and as a last resort compare canary and stable error ratios against each other instead of against a fixed number. Rerun flapcheck after each change to see the effect; the numbers are what justify the change in review."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd .. && rm -r lab3"
        }
      ]
    },
    {
      "id": "lab-4-expand-contract",
      "title": "Lab 4: Rename a column on a live table without breaking the old version",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: perform the users.name to users.full_name change with expand, migrate and contract steps on PostgreSQL, see the one-step rename fail the old query, prove that the validated CHECK avoids a second scan, and then watch a long transaction turn a harmless ALTER into an outage until `lock_timeout` is set."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 logistics",
          "text": "Time: 30 to 40 minutes. Prerequisites: Docker (or any PostgreSQL 13 or newer) and psql. The SQL below ran against PostgreSQL 17.6 installed locally; the Docker start-up command is the equivalent for your machine and was not run, because no Docker daemon was available. Timings are machine-dependent."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Start PostgreSQL and create a database called lab (commands below).",
            "Run `01-setup.sql`: 100,000 users with a NOT NULL name column.",
            "Run `02-bad-rename.sql` and read the error the old app version would get.",
            "Run `03-expand.sql`, then `04-backfill.sql`, then `05-enforce.sql` (all listed in the migrations section).",
            "Run `06-proof.sql` and confirm the second table logs that existing constraints are sufficient.",
            "Save `lockqueue.sh`. Run it with `./lockqueue.sh 0`: session A holds a transaction, B runs an ALTER, C is an ordinary SELECT.",
            "Run it again with `./lockqueue.sh 1s`, which sets a lock_timeout for the migration."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 1. Run with Docker, then point psql at it. The data is thrown away with the container.",
          "source": "docker run --rm -d --name relpg -e POSTGRES_PASSWORD=lab -p 54329:5432 postgres:17\nexport PGPASSWORD=lab PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres\npsql -d postgres -c \"create database lab\""
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "01-setup.sql: 100,000 users.",
          "source": "DROP TABLE IF EXISTS users;\nCREATE TABLE users (id bigserial PRIMARY KEY, name text NOT NULL, email text NOT NULL);\nINSERT INTO users (name, email)\nSELECT 'user ' || g, 'user' || g || '@example.com' FROM generate_series(1, 100000) g;\nANALYZE users;\nSELECT count(*) AS rows FROM users;"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "lockqueue.sh: A is a transaction that read the table and stays open for 6 seconds, B is the migration, C is an ordinary query that arrives after B.",
          "source": "#!/usr/bin/env bash\n# Usage: ./lockqueue.sh [lock_timeout]   e.g. ./lockqueue.sh 1s\nLT=${1:-0}\nP=\"psql -d lab -X -q\"\n$P -c \"ALTER TABLE users DROP COLUMN IF EXISTS note\" >/dev/null\n\n# A: a long transaction that has read users and is still open (a report, a forgotten BEGIN)\n$P -c \"BEGIN; SELECT count(*) FROM users; SELECT pg_sleep(6); COMMIT;\" >/dev/null &\nsleep 1\n\n# B: the migration\n( $P -c \"SET lock_timeout = '$LT'; ALTER TABLE users ADD COLUMN note text\" 2>&1 | sed 's/^/B: /' ) &\nsleep 1\n\n# C: an ordinary application query that arrives after B\nSTART=$(python3 -c \"import time;print(time.time())\")\n$P -c \"SELECT id FROM users WHERE id = 1\" >/dev/null\nEND=$(python3 -c 'import time;print(time.time())')\npython3 -c \"print('C: simple SELECT waited %.1f s' % ($END - $START))\" 2>/dev/null || true\nwait"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation without a lock timeout (real output): C, a plain primary-key SELECT, waited 4.0 seconds. B was waiting for A to finish, and PostgreSQL queued C behind B, so one harmless ADD COLUMN stalled reads.",
          "source": "C: simple SELECT waited 4.0 s"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "With lock_timeout 1s: B gives up after one second and C is unaffected (0.2 seconds).",
          "source": "B: ERROR:  canceling statement due to lock timeout\nC: simple SELECT waited 0.2 s"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Debug this: the migration that froze the checkout",
          "text": "Reproduce with ./lockqueue.sh 0 and read the symptom: unrelated queries stall for as long as the oldest open transaction. First command in production: look at what is waiting and what holds the lock, using pg_stat_activity (its wait_event_type column shows Lock for waiters) and pg_locks. Cause: B requested an ACCESS EXCLUSIVE lock and could not get it while A held ACCESS SHARE, and later arrivals queue behind the pending exclusive request. Fix and prevention: set `lock_timeout` for migrations (and retry), keep transactions short, and kill or wait out the long transaction before the migration. The contract step, `DROP COLUMN name`, goes in a later release once nothing reads it."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "docker stop relpg"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four release failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "Each scenario gives the symptom, the first three commands, what each output tells you, the root cause, the fix and the prevention. The commands that touch a cluster or cloud account are for your own environment; none of them were run for this guide, so outputs are described, not pasted."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The first three commands for each scenario, in order.",
          "source": "1. AssumeRoleWithWebIdentity denied\n   gh run view <run-id> --log | grep -i \"assume\"\n   (debug step) decode the token payload claims, never print the token\n   aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRoleWithWebIdentity\n\n2. Production half-deployed after two quick merges\n   gh run list --workflow deploy-prod.yml --limit 5\n   grep -n \"cancel-in-progress\" .github/workflows/deploy-prod.yml\n   kubectl get rs -l app=api   # two ReplicaSets with partial replicas\n\n3. Rollback undone ten minutes later\n   kubectl rollout history deployment/api\n   argocd app get api          # sync policy, health, last sync revision\n   git log --oneline -5 -- k8s/api\n\n4. Pipeline red one run in ten, no code change\n   gh run list --branch main --limit 30 --json conclusion,headSha\n   gh run rerun <run-id> --failed   # does the same SHA pass on rerun\n   grep -rn \"sleep\\|Date.now\\|random\" tests/ | head"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: not authorized to perform sts:AssumeRoleWithWebIdentity",
          "text": "Symptom: the deploy job fails at credential configuration after a workflow edit. Command 1 shows the failing step and the role ARN. Command 2, a debug step that prints the decoded claims, shows the real `sub`, for example `repo:acme/app:environment:production` where the role expects a branch subject. Command 3, CloudTrail, confirms the denied call and which role it targeted. Root cause: the token subject changed because the job gained an `environment:`, or the audience or issuer in the trust policy is wrong. Fix: set the exact new subject in the trust policy. Prevention: keep one role per environment, write the expected subject in the workflow as a comment, and never loosen to a wildcard to get green."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: production is half-deployed",
          "text": "Symptom: two merges landed within a minute and production serves a mix of versions with failing health checks. Command 1 shows the first run cancelled and the second started. Command 2 finds `cancel-in-progress: true` copied from the CI workflow. Command 3 shows two ReplicaSets, neither at full strength. Root cause: cancelling a deploy mid-flight. Fix: let the newer run finish, which re-converges the environment, then set `cancel-in-progress: false`. Prevention: deploy concurrency groups queue and never cancel, and the deploy script must be idempotent so re-running converges."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: the rollback that came back",
          "text": "Symptom: someone ran the undo command and errors stopped, then returned about ten minutes later. Command 1 shows a new revision that is the bad image again. Command 2 shows Argo CD with automated sync and self-heal and a last-synced revision equal to the bad commit. Command 3 shows the bad commit is still the head of the manifests path. Root cause: Git is the desired state, and the controller restored it. Fix: revert the commit in Git (or pause auto-sync as a deliberate break-glass step and follow up in Git). Prevention: put the GitOps rollback, a revert, in the runbook as the first line, and alert on out-of-sync."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: red builds that pass on rerun",
          "text": "Symptom: main fails about one run in ten with no relevant change. Command 1 lists conclusions per commit and shows failures scattered with no pattern by author. Command 2 reruns the failed jobs on the same SHA and they pass, which is the definition of flaky. Command 3 searches for time, randomness and sleeps in the tests and finds a fixed sleep waiting for a background job. Root cause: a race in a test, not in the product. Fix: wait on a condition with a timeout, and in the meantime quarantine the test with an owner and a deadline. Prevention: run the flake detector from the pipeline section on history weekly and make the flaky count a tracked number."
        }
      ]
    },
    {
      "id": "limits-next-steps",
      "title": "What this guide leaves out and where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "The guide teaches the shape of a release system and runs the parts that fit on a laptop. It does not cover Jenkins or GitLab CI syntax, mobile and app-store release trains, monorepo build graphs, service mesh traffic splitting in detail, multi-region failover, or compliance approval workflows. It also does not install Argo CD, Argo Rollouts or cosign, so the Kubernetes and signing parts are checked as YAML and as logic simulations, not as running systems. Treat those as the next exercise: install kind, deploy Argo Rollouts, apply the analysis template against a Prometheus you run locally, and ship a version that returns errors on purpose."
        },
        {
          "type": "list",
          "items": [
            "Read the Argo Rollouts analysis documentation end to end, including background analysis and the experiment step.",
            "Read GitHub's Secure use reference and then audit one real workflow you own with the checks from Lab 1.",
            "Set up OIDC to a sandbox AWS account and deliberately break the trust policy three ways to learn the error messages.",
            "Read the DORA research pages and compute your own team's five metrics from the deploy tool for the last quarter.",
            "Rehearse one destructive migration on a production-sized copy: time it, measure lock waits, and write the rollback and restore plan."
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Chain coverage check",
          "text": "Topics from the practice chains covered here: rolling, blue/green, canary and shadow (strategies); graceful draining (draining); flags and kill switches (flags); expand/contract and the schema rollback trap (migrations and Lab 4); pinning and least-privilege tokens, script injection and pull_request_target (Actions security and Lab 1); OIDC (oidc); reusable workflows, matrices, caching and concurrency, environments and runners (workflow structure); pipeline design, flaky tests and trunk-based development (pipeline design); semver, changelogs and immutable artifacts (versions and Lab 2); DORA (dora-metrics); canary analysis (canary and Lab 3); rollback triage (rollback-triage); signing and provenance (signing)."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "GitHub Docs: Configuring OpenID Connect in Amazon Web Services",
      "url": "https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws",
      "note": "Source for the issuer URL, the sts.amazonaws.com audience, the sub claim formats for branch and environment, the trust policy shape and the id-token: write permission."
    },
    {
      "title": "GitHub Docs: Secure use reference",
      "url": "https://docs.github.com/en/actions/reference/security/secure-use",
      "note": "Source for the intermediate environment variable fix for script injection, SHA pinning, least-privilege GITHUB_TOKEN and the pull_request_target warnings."
    },
    {
      "title": "Argo Rollouts: Analysis and progressive delivery",
      "url": "https://argo-rollouts.readthedocs.io/en/stable/features/analysis/",
      "note": "Source for AnalysisTemplate fields (interval, count, failureLimit default 0, successCondition), inline and background analysis, and abort behaviour."
    },
    {
      "title": "PostgreSQL documentation: ALTER TABLE",
      "url": "https://www.postgresql.org/docs/current/sql-altertable.html",
      "note": "Source for NOT VALID, VALIDATE CONSTRAINT taking SHARE UPDATE EXCLUSIVE, and SET NOT NULL skipping the scan when a valid CHECK constraint proves it. Lab SQL ran against PostgreSQL 17.6."
    },
    {
      "title": "Semantic Versioning 2.0.0",
      "url": "https://semver.org/",
      "note": "Source for the MAJOR, MINOR and PATCH rules and the precedence rules for pre-releases and build metadata used in the version-ordering script."
    },
    {
      "title": "Conventional Commits 1.0.0",
      "url": "https://www.conventionalcommits.org/en/v1.0.0/",
      "note": "Source for feat and fix types, the BREAKING CHANGE footer, the exclamation mark marker and their SemVer mapping, which the release script implements."
    },
    {
      "title": "DORA: software delivery performance metrics",
      "url": "https://dora.dev/guides/dora-metrics/",
      "note": "Source for the current five-metric model: change lead time, deployment frequency, failed deployment recovery time, change fail rate and deployment rework rate."
    },
    {
      "title": "Sigstore documentation: verifying signatures with cosign",
      "url": "https://docs.sigstore.dev/cosign/verifying/verify/",
      "note": "Source for keyless verification flags --certificate-identity and --certificate-oidc-issuer. The regexp variant of the identity flag is not covered on that page and is marked as such in the text."
    },
    {
      "title": "Kubernetes documentation: Deployments",
      "url": "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",
      "note": "Rolling update semantics for maxSurge and maxUnavailable, revision history and rollback. Only the first part of this long page was read; defaults are quoted from that part."
    },
    {
      "title": "actionlint 1.7.12",
      "url": "https://github.com/rhysd/actionlint",
      "note": "The workflow linter used in Lab 1, built from source with go install. Its output in this guide was produced by that build; the repository documentation was not otherwise read."
    }
  ]
}
