import type { Topic } from '../schema'

const L = (...lines: string[]): string => lines.join('\n')

export const topic: Topic = {
  slug: 'flagship',
  number: 28,
  title: 'The flagship project',
  tier: 'Tier 6 · Interview craft',
  emoji: '🏁',
  blurb: 'Defend your own system end to end.',
  chains: [
    // ───────────────────────── 1. The pitch ─────────────────────────
    {
      id: 'flag-pitch',
      title: 'Tell me about something you built',
      level: 'warmup',
      setup:
        'The interviewer has your resume open and points at the flagship project. They want a two-minute story, then they will pick at it. All measured numbers below are placeholders: use your own.',
      steps: [
        {
          id: 'flag-pitch-1',
          kind: 'open',
          interviewer:
            "Tell me about something you built that you're proud of. Give me the two-minute version: what it is, why it exists, and what was hard.",
          modelAnswer:
            "I built an order-processing platform end to end as a production-style system: two or three services behind a React frontend, Postgres, Redis and a queue, running on Kubernetes in a multi-AZ VPC, delivered through GitOps. I treated it as if real users depended on it, because that is the only way to learn the operational parts.\n\nThe problem I set myself was to make a risky change cheap: a developer merges, and a signed image reaches production behind a canary that rolls itself back if the SLO is breached. The hard parts were correctness under failure, so **idempotency and the transactional outbox**, and **proving it works**, so load tests, a game day and a postmortem.\n\nI have numbers rather than adjectives. For instance, deploy time went from X minutes to Y, p99 on checkout stayed under Z ms at N requests per second, and a deliberately killed node caused no failed orders. Everything is in the repo: README with an architecture diagram, ADRs, a cost report, and a one-page 'what I would do differently'. Happy to go deep on any layer.",
          keyPoints: [
            'States what the system is and why it exists in one breath',
            'Names the hard problems, not just the tech list',
            'Gives measured results (as examples, not invented facts)',
            'Mentions written artifacts: ADRs, cost report, postmortem',
            'Invites the interviewer to pick a layer',
          ],
          code: {
            lang: 'text',
            caption: 'A shape worth rehearsing: context, constraint, decision, result.',
            source: L(
              'Context   : who uses it, what breaks if it is down',
              'Constraint: one-engineer budget, must roll back automatically',
              'Decision : EKS + Argo CD + Argo Rollouts, outbox for events',
              'Result   : p99 X -> Y ms, deploy N -> M min, game day: 0 lost orders',
            ),
          },
        },
        {
          id: 'flag-pitch-2',
          kind: 'mcq',
          bridge: "Good, that's a clear opening. Now let me see how you handle numbers.",
          interviewer:
            "You claim a result on your project. Which phrasing will survive a skeptical follow-up best?",
          options: [
            {
              text: "'It is much faster and more reliable now.'",
              why: 'Adjectives with no baseline invite the follow-up you cannot answer: faster than what, measured how?',
            },
            {
              text: "'p99 checkout latency went from X to Y ms under a k6 test at N rps on the same hardware.'",
              why: 'It names a metric, a before and after, the load and the conditions, so it can be probed and reproduced.',
            },
            {
              text: "'Everything scales to millions of users.'",
              why: 'An untested scale claim is the easiest one to puncture; you have no evidence behind it.',
            },
            {
              text: "'I used best practices throughout.'",
              why: 'It says nothing specific and gives the interviewer nothing to verify or discuss.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'flag-pitch-3',
          kind: 'oneword',
          bridge: 'Fine. Next, a document type I expect to see in the repo.',
          interviewer:
            'What is the short document, usually one per significant choice, that records context, the options considered, the decision and its consequences?',
          accepted: ['ADR', 'architecture decision record', 'decision record'],
          explanation:
            'An Architecture Decision Record captures one decision with its alternatives and consequences. It lets you defend a choice months later without relying on memory.',
        },
        {
          id: 'flag-pitch-4',
          kind: 'open',
          bridge: "Good. Now the question I always end on.",
          interviewer: 'If you started this project again tomorrow, what would you do differently?',
          modelAnswer:
            "Three things, and I wrote them in the repo's 'what I would do differently' page. First, I would define the SLOs and the observability before the second service, not after. I retrofitted tracing and it cost me a week of chasing missing context propagation.\n\nSecond, I over-built the platform for the team size. For one team, ECS on Fargate would have run with a fraction of the operational surface, and I chose EKS partly to learn, so I would say that honestly and record it in the ADR as a trade-off rather than pretend it was pure need.\n\nThird, I would load-test earlier. I found the connection-pool exhaustion in week eight with a k6 run; a smoke test in CI from day one would have caught it in week two.\n\nWhat I would keep: the outbox, signed images with admission enforcement, and canary on SLO. Those paid for themselves in the game day. The point of the list is that I can name regrets with evidence, which tells me the project taught me something.",
          keyPoints: [
            'Names concrete regrets with causes',
            'Admits where a choice was partly for learning',
            'Says what they would keep, and why',
            'Shows evidence-driven reflection, not false humility',
          ],
        },
      ],
      takeaway:
        'Rehearse a two-minute story with a problem, hard parts and measured results, plus an honest list of regrets. Placeholders are fine while studying; real numbers are mandatory in the interview.',
    },

    // ───────────────────────── 2. EKS vs ECS ─────────────────────────
    {
      id: 'flag-eks-ecs',
      title: 'Why EKS and not ECS?',
      level: 'core',
      setup:
        'The interviewer sees EKS on your diagram and suspects resume-driven design. Be ready to defend it on trade-offs, or concede where ECS would have won.',
      steps: [
        {
          id: 'flag-eks-ecs-1',
          kind: 'open',
          interviewer:
            "You ran three small services on EKS. That's a lot of machinery. Why not ECS on Fargate?",
          modelAnswer:
            "Honestly, ECS on Fargate would have been simpler to operate and I say so up front. I chose EKS for reasons I wrote down in an ADR: the ecosystem I wanted to demonstrate, Argo CD and Argo Rollouts for progressive delivery, Kyverno for admission policy, NetworkPolicies and External Secrets, all of which are Kubernetes-native and portable.\n\nThe cost is real. EKS adds a control-plane fee, node upgrades, add-on versioning, and a much larger failure surface. ECS gives me a deployment circuit breaker and CodeDeploy blue-green, which cover some of what I used Rollouts for, with far less to run.\n\nSo my recommendation depends on context. For one team with a handful of services and no need for custom controllers, **ECS Fargate**. If I need policy-as-code at admission, a service mesh, multi-cloud portability or a platform others will build on, **EKS**. In this project the goal was to prove the whole platform skill set, which is a legitimate reason, but I would not claim it as a business requirement. I measured the operational tax in hours per month on upgrades, for instance X hours.",
          keyPoints: [
            'Concedes ECS is simpler for small teams',
            'Names the actual drivers: ecosystem, admission policy, progressive delivery',
            'Lists EKS operational costs: control plane, upgrades, add-ons',
            'Gives a context-dependent recommendation',
            'Honest about learning as a goal, recorded in an ADR',
          ],
        },
        {
          id: 'flag-eks-ecs-2',
          kind: 'mcq',
          bridge: "Fair, that's honest. Let me probe what you'd actually give up.",
          interviewer:
            'Which of these is a real reason to prefer EKS over ECS, rather than a myth?',
          options: [
            {
              text: 'ECS cannot run containers across multiple availability zones.',
              why: 'ECS services spread tasks across AZs routinely, so this is a myth.',
            },
            {
              text: 'Kubernetes admission controllers and CRDs let you enforce policy and add custom controllers that ECS has no equivalent for.',
              why: 'Admission webhooks and CRDs are Kubernetes extensibility points, and tools like Kyverno and Argo Rollouts are built on them.',
            },
            {
              text: 'EKS is always cheaper because there is no per-task pricing.',
              why: 'EKS charges a control-plane fee plus node cost, and idle node capacity is yours to pay for, so it is not always cheaper.',
            },
            {
              text: 'ECS cannot pull images from private registries.',
              why: 'ECS pulls from ECR and other private registries using the task execution role, so this is false.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'flag-eks-ecs-3',
          kind: 'code-fill',
          bridge: 'Show me how the cluster is provisioned, since you said Terraform modules.',
          interviewer: 'Fill in the blanks in the module call that wires the cluster into the VPC.',
          lang: 'hcl',
          template: L(
            'module "eks" {',
            '  ___ = "./modules/eks"',
            '',
            '  cluster_name = "flagship"',
            '  vpc_id       = module.vpc.vpc_id',
            '  subnet_ids   = module.vpc.___',
            '}',
          ),
          blanks: [['source'], ['private_subnet_ids', 'private_subnets']],
          explanation:
            'A module call needs a source. Worker nodes belong in private subnets, so the VPC module should export those IDs as outputs and the EKS module consumes them. Exact output names are yours to define.',
        },
        {
          id: 'flag-eks-ecs-4',
          kind: 'open',
          bridge: 'Good. You said operational tax. Let me ask about money.',
          interviewer:
            'What did the cluster cost, and what did you do to bring the bill down without hurting reliability?',
          modelAnswer:
            "I tracked cost in a report with a monthly breakdown, and I would present it as: control plane, nodes, NAT gateways, load balancers, data transfer, observability storage. For instance, the NAT gateways and idle node capacity were the two biggest surprises, a few tens of percent of the bill.\n\nWhat I did, in order of safety. First, right-size using actual requests versus usage, since requests drive scheduling and therefore node count. Second, use **Karpenter or cluster autoscaler** with consolidation so nodes follow the pods. Third, put stateless workloads on Spot with a small on-demand baseline and PodDisruptionBudgets so interruptions are survivable. Fourth, add VPC endpoints for ECR and S3 so image pulls skip NAT data charges.\n\nWhat I did not do: Spot for the database or for single-replica workloads, because the savings do not justify the failure mode. I verified with the load test that p99 and error rate stayed inside the SLO after each change, and I would report the result as a before and after, X dollars per month to Y.",
          keyPoints: [
            'Breaks cost down by component, with NAT and idle capacity called out',
            'Right-sizing from real usage before buying commitments',
            'Spot with baseline and PodDisruptionBudgets',
            'VPC endpoints to cut NAT data charges',
            'Validates savings against the SLO with a load test',
          ],
          code: {
            lang: 'yaml',
            caption: 'PDB so Spot interruptions and node consolidation cannot take every replica at once.',
            source: L(
              'apiVersion: policy/v1',
              'kind: PodDisruptionBudget',
              'metadata:',
              '  name: orders',
              'spec:',
              '  minAvailable: 2',
              '  selector:',
              '    matchLabels:',
              '      app: orders',
            ),
          },
        },
      ],
      takeaway:
        'Defend EKS by naming the capability you needed and the operational tax you paid, and concede when ECS would have been enough. Cost claims should come with a component breakdown and an SLO check.',
    },

    // ───────────────────────── 3. Outbox ─────────────────────────
    {
      id: 'flag-outbox',
      title: 'Why the transactional outbox?',
      level: 'core',
      setup:
        'Your order service writes to Postgres and must also announce events to other services through a queue. The interviewer wants to know why you did not simply publish after commit.',
      steps: [
        {
          id: 'flag-outbox-1',
          kind: 'open',
          interviewer:
            "Your order service saves an order and publishes an event. Why did you build an outbox instead of just calling the queue after the commit?",
          modelAnswer:
            "Because that is a dual write, and a dual write cannot be atomic across Postgres and a broker. If the process crashes after commit but before publish, the order exists and nobody downstream ever hears about it. If I publish first and the commit fails, I announced an order that does not exist.\n\nWith the outbox I insert the order **and** an outbox row in the same local transaction. A relay process then reads unpublished rows, publishes them, and marks them sent. Atomicity comes from the database, and the broker only ever sees committed facts.\n\nThe trade-off is that delivery becomes **at-least-once**: the relay can publish and crash before marking the row, so it republishes. Consumers must be idempotent, so I dedupe on the event id. There is also added latency, a poll interval or a few hundred milliseconds, and the table needs cleanup. The alternative is change data capture with something like Debezium reading the WAL, which avoids polling but adds infrastructure. For this scale I chose a polling relay, and I measured outbox lag as a metric, for instance p99 lag under X ms.",
          keyPoints: [
            'Names the dual-write problem and both failure orders',
            'Order and outbox row share one transaction',
            'Accepts at-least-once and requires idempotent consumers',
            'Mentions CDC as the alternative and why not chosen',
            'Monitors outbox lag',
          ],
          code: {
            lang: 'sql',
            caption: 'Relay claims a batch without blocking other relay instances.',
            source: L(
              'SELECT id, topic, payload',
              'FROM outbox',
              'WHERE published_at IS NULL',
              'ORDER BY id',
              'LIMIT 100',
              'FOR UPDATE SKIP LOCKED;',
            ),
          },
        },
        {
          id: 'flag-outbox-2',
          kind: 'code-bug',
          bridge: 'Here is the version a teammate wrote before the outbox. Find the problem.',
          interviewer: 'Click the line that makes this handler unsafe.',
          code: {
            lang: 'typescript',
            source: L(
              'async function createOrder(pool: Pool, bus: Bus, input: OrderInput): Promise<string> {',
              '  const client = await pool.connect()',
              '  try {',
              "    await client.query('BEGIN')",
              "    const { rows } = await client.query('INSERT INTO orders (customer_id, total) VALUES ($1, $2) RETURNING id', [input.customerId, input.total])",
              "    await client.query('COMMIT')",
              "    await bus.publish('order.created', { id: rows[0].id })",
              '    return rows[0].id',
              '  } finally { client.release() }',
              '}',
            ),
          },
          bugLines: [7],
          explanation:
            'Publishing after COMMIT is a dual write. A crash between the commit and the publish loses the event permanently. Insert an outbox row inside the transaction and let a relay publish it.',
          fixedSource: L(
            'async function createOrder(pool: Pool, input: OrderInput): Promise<string> {',
            '  const client = await pool.connect()',
            '  try {',
            "    await client.query('BEGIN')",
            "    const { rows } = await client.query('INSERT INTO orders (customer_id, total) VALUES ($1, $2) RETURNING id', [input.customerId, input.total])",
            "    await client.query('INSERT INTO outbox (topic, payload) VALUES ($1, $2)', ['order.created', { id: rows[0].id }])",
            "    await client.query('COMMIT')",
            '    return rows[0].id',
            '  } catch (err) { await client.query(\'ROLLBACK\'); throw err } finally { client.release() }',
            '}',
          ),
        },
        {
          id: 'flag-outbox-3',
          kind: 'oneword',
          bridge: 'Right. The outbox gives you duplicates, though.',
          interviewer:
            'Because delivery is at-least-once, what property must every consumer have so a redelivered event does not apply twice?',
          accepted: ['idempotent', 'idempotency', 'idempotence'],
          explanation:
            'An idempotent consumer produces the same end state whether an event is handled once or several times, typically by recording processed event ids in the same transaction as its side effect.',
        },
        {
          id: 'flag-outbox-4',
          kind: 'open',
          bridge: 'Good. Now tell me when it went wrong.',
          interviewer:
            'Did the outbox ever misbehave in testing? What would you watch in production?',
          modelAnswer:
            "Yes, in testing I found two issues that I would call out as the real lessons. First, with two relay instances and a plain SELECT, both published the same rows. Adding `FOR UPDATE SKIP LOCKED` fixed the contention, and the consumer-side dedupe made the remaining duplicates harmless. I proved this in a test that killed the relay between publish and mark.\n\nSecond, ordering. Ordering by id inside one relay is fine, but with parallel relays events for the same aggregate can arrive out of order. If order matters per order id, I either partition by aggregate id on the broker or have consumers use a version number and ignore stale events.\n\nIn production I would watch **outbox lag** (age of the oldest unpublished row), the unpublished row count, relay publish error rate, and table bloat. I would alert on lag against the latency promise to downstream services. Cleanup is a batch delete of published rows older than a retention window, and I would track the vacuum behaviour of that hot table. Results I would quote: lag p99 X ms, zero lost events in N fault-injection runs.",
          keyPoints: [
            'Concurrent relays cause duplicates; fixed with SKIP LOCKED plus consumer dedupe',
            'Raises ordering as a separate concern',
            'Watches oldest-unpublished age as the key SLI',
            'Plans table cleanup and bloat',
            'Backs the claim with a fault-injection test',
          ],
        },
      ],
      takeaway:
        'The outbox turns a dual write into one local transaction and pushes the hard part to idempotent consumers. Be ready to name its costs: at-least-once delivery, ordering, lag and cleanup.',
    },

    // ───────────────────────── 4. Canary on SLO ─────────────────────────
    {
      id: 'flag-canary-slo',
      title: 'Canary releases that roll back on SLO breach',
      level: 'deep',
      setup:
        'Your delivery pipeline hands a signed image to Argo CD, which syncs an Argo Rollouts resource. The interviewer wants the mechanism, not the slogan.',
      steps: [
        {
          id: 'flag-canary-slo-1',
          kind: 'open',
          interviewer:
            "You say deployments 'roll back automatically on SLO breach'. Walk me through exactly how that works, and why you chose canary analysis over a manual check.",
          modelAnswer:
            "Argo CD syncs a Rollout from Git. The Rollout shifts traffic in steps, for instance 10 percent, then 50 percent, then 100, and at each step it runs an **AnalysisRun** built from an AnalysisTemplate. The template queries Prometheus for the canary's success rate and latency. If the result breaks the condition more than the failure limit allows, the analysis fails, and Rollouts aborts and shifts traffic back to the stable ReplicaSet. No human is in the loop.\n\nI chose this over a manual check because humans are slow and inconsistent at 2am, and because the canary exposes only a small slice of users to a bad build. The analysis uses the same SLI as the SLO, so the rollback criterion is the user promise, not an arbitrary threshold.\n\nTrade-offs: you need enough traffic in the canary slice for the metric to be statistically meaningful, so low-traffic services get a longer step or a synthetic load. Analysis can also flap if the query window is too short. And database migrations must be backward compatible, since rollback of code does not roll back schema. In recent versions of Argo Rollouts, check the exact field names in the docs for your version.",
          keyPoints: [
            'Rollout steps shift traffic gradually',
            'AnalysisRun queries the same SLI as the SLO',
            'Failure aborts and returns traffic to stable automatically',
            'Needs enough canary traffic for a meaningful signal',
            'Schema changes must be backward compatible for rollback',
          ],
          code: {
            lang: 'yaml',
            caption: 'AnalysisTemplate: success rate from Prometheus (field names per recent Argo Rollouts versions).',
            source: L(
              'apiVersion: argoproj.io/v1alpha1',
              'kind: AnalysisTemplate',
              'metadata:',
              '  name: success-rate',
              'spec:',
              '  args:',
              '    - name: service',
              '  metrics:',
              '    - name: success-rate',
              '      interval: 1m',
              '      count: 5',
              '      failureLimit: 1',
              '      successCondition: result[0] >= 0.995',
              '      provider:',
              '        prometheus:',
              '          address: http://prometheus.monitoring:9090',
              '          query: |',
              '            sum(rate(http_requests_total{service="{{args.service}}",code!~"5.."}[2m]))',
              '            /',
              '            sum(rate(http_requests_total{service="{{args.service}}"}[2m]))',
            ),
          },
        },
        {
          id: 'flag-canary-slo-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the Rollout side that references it.',
          interviewer: 'Fill in the resource kind and the step that sets the canary traffic percentage.',
          lang: 'yaml',
          template: L(
            'apiVersion: argoproj.io/v1alpha1',
            'kind: ___',
            'metadata:',
            '  name: orders',
            'spec:',
            '  strategy:',
            '    canary:',
            '      steps:',
            '        - ___: 10',
            '        - pause: { duration: 5m }',
            '        - analysis:',
            '            templates:',
            '              - templateName: success-rate',
          ),
          blanks: [['Rollout'], ['setWeight']],
          explanation:
            'Argo Rollouts replaces Deployment with a Rollout kind, and canary steps use setWeight to set the percentage of traffic sent to the new version. Exact traffic-routing behaviour depends on whether you use an ingress, a service mesh or the Gateway API plugin.',
        },
        {
          id: 'flag-canary-slo-3',
          kind: 'mcq',
          bridge: 'Now a failure mode. A bad release slipped through once.',
          interviewer:
            'The canary passed analysis, but the full rollout then broke checkout for a small customer segment. What is the most likely gap in the analysis?',
          options: [
            {
              text: 'The metric was aggregated across all traffic, so a low-volume segment failing was invisible in the overall success rate.',
              why: 'Aggregate SLIs hide small cohorts. Analysis should include per-route or per-segment queries or a business metric such as checkout success.',
            },
            {
              text: 'Prometheus cannot be used as an analysis provider.',
              why: 'Prometheus is a supported provider, so the tool itself is not the gap.',
            },
            {
              text: 'Canaries only work with 50 percent traffic splits.',
              why: 'Canary weights are configurable, and small slices are the point of a canary.',
            },
            {
              text: 'Argo CD does not sync Rollout resources.',
              why: 'Argo CD syncs any Kubernetes resource, including CRDs like Rollouts, if the CRD is installed.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'flag-canary-slo-4',
          kind: 'open',
          bridge: 'That makes sense. Last piece: prove it to me.',
          interviewer:
            'How did you verify the rollback actually works, and what did the result show?',
          modelAnswer:
            "I do not trust an automated rollback I have never watched fire, so I tested it deliberately. I shipped a build with an injected 500 error on a route, behind a feature flag set on in the canary only, and watched the Rollout go from progressing to degraded and traffic return to stable.\n\nThe things I measured were time to detect, time to abort, and customer impact. For instance, detection took X minutes, bounded by the analysis interval times the failure limit, and the blast radius was the canary weight, so about 10 percent of requests for Y minutes. That drove a design choice: I shortened the first step's interval and kept the failure limit at one for the first step only, because early steps should be strict.\n\nI also tested the unhappy paths. Analysis inconclusive because Prometheus was down: I configured it to fail closed, so no data means no promotion. And a slow-burn regression that passes a five-minute window: that is caught later by the burn-rate alert, not by canary analysis, so the two are complementary.\n\nI recorded the run in the game-day report with screenshots of the Rollout timeline.",
          keyPoints: [
            'Injects a real failure rather than trusting configuration',
            'Measures time to detect, time to abort and blast radius',
            'Fails closed when the metrics backend is unavailable',
            'Knows canary analysis misses slow burns and relies on burn-rate alerts too',
            'Documents the result',
          ],
        },
      ],
      takeaway:
        'Canary on SLO means the rollback criterion is the user-facing SLI, enforced by an analysis that fails closed. Prove it by injecting a bad build, and know what it cannot catch.',
    },

    // ───────────────────────── 5. Supply chain ─────────────────────────
    {
      id: 'flag-supply-chain',
      title: 'OIDC, SBOM, Cosign and admission enforcement',
      level: 'core',
      setup:
        'The interviewer picks apart the delivery pipeline: how GitHub Actions gets into AWS, and how a cluster knows an image is trustworthy.',
      steps: [
        {
          id: 'flag-supply-chain-1',
          kind: 'open',
          interviewer:
            "Walk me through the path from a merged PR to a running pod. Where do credentials live, and how does the cluster know the image is legitimate?",
          modelAnswer:
            "On merge, GitHub Actions authenticates to AWS with **OIDC**: the workflow gets a short-lived token, and an IAM role's trust policy only accepts tokens whose subject matches my repo and branch. So there are no long-lived AWS keys in secrets to leak or rotate.\n\nThe job builds the image, pushes to ECR, scans it, generates an SBOM, and then signs the image **by digest** with Cosign keyless, using the same OIDC identity. The SBOM is attached as an attestation. Then the job commits the new digest to the GitOps repo and Argo CD syncs it.\n\nAt admission, a Kyverno policy verifies that the image signature was made by my workflow identity from my repository. In recent versions the verifyImages rule supports keyless attestors, though you should check the field names for your Kyverno version. An unsigned or foreign image is rejected before it can be scheduled.\n\nThe trade-off is complexity and a new failure mode: if the signature verification service or Rekor is unreachable, deploys can stall. I decided that failing closed was correct for production, and I measured the added pipeline time, for instance X seconds.",
          keyPoints: [
            'OIDC to AWS with a scoped trust policy, no static keys',
            'Signs by digest, not tag',
            'SBOM generated and attached as an attestation',
            'Admission verification ties the image to the workflow identity',
            'Names the failure-closed trade-off',
          ],
          code: {
            lang: 'yaml',
            caption: 'Sign and attest by digest (steps from the release job).',
            source: L(
              '- name: Generate SBOM',
              '  run: syft "$IMAGE@$DIGEST" -o spdx-json > sbom.spdx.json',
              '- name: Sign and attest',
              '  run: |',
              '    cosign sign --yes "$IMAGE@$DIGEST"',
              '    cosign attest --yes --type spdxjson --predicate sbom.spdx.json "$IMAGE@$DIGEST"',
            ),
          },
        },
        {
          id: 'flag-supply-chain-2',
          kind: 'code-bug',
          bridge: 'Here is the first draft of that workflow. What is wrong with the signing step?',
          interviewer: 'Click the line that undermines the signature.',
          code: {
            lang: 'yaml',
            caption: 'AWS login steps omitted for brevity.',
            source: L(
              'name: release',
              'on:',
              '  push:',
              '    branches: [main]',
              'permissions:',
              '  id-token: write',
              '  contents: read',
              'jobs:',
              '  build:',
              '    runs-on: ubuntu-latest',
              '    env: { IMAGE: 123456789012.dkr.ecr.eu-west-1.amazonaws.com/orders }',
              '    steps:',
              '      - uses: actions/checkout@v4',
              '      - run: docker build -t "$IMAGE:$GITHUB_SHA" . && docker push "$IMAGE:$GITHUB_SHA"',
              '      - run: cosign sign --yes "$IMAGE:$GITHUB_SHA"',
            ),
          },
          bugLines: [15],
          explanation:
            'Signing a tag is ambiguous: tags are mutable, so the signature may end up associated with different content than the one you built (and Cosign warns about it). Resolve the pushed digest and sign image@sha256:..., then deploy by digest.',
          fixedSource: L(
            '      - id: push',
            '        uses: docker/build-push-action@v6',
            '        with:',
            '          push: true',
            '          tags: ${{ env.IMAGE }}:${{ github.sha }}',
            '      - run: cosign sign --yes "$IMAGE@${{ steps.push.outputs.digest }}"',
          ),
        },
        {
          id: 'flag-supply-chain-3',
          kind: 'mcq',
          bridge: 'Right. Now the cluster side.',
          interviewer:
            'A Kyverno policy verifies signatures but is set to audit rather than enforce, and an unsigned image runs in production. What happened?',
          options: [
            {
              text: 'Audit mode records violations in reports but does not block the pod, so the unsigned image was admitted.',
              why: 'Audit surfaces violations without blocking. Enforcement is a separate setting (named differently across Kyverno versions), so check which mode is active.',
            },
            {
              text: 'Cosign signatures expired and the image became invalid.',
              why: 'Keyless signatures are verified against a certificate valid at signing time, as recorded in the transparency log. Expiry is not the cause here.',
            },
            {
              text: 'Kyverno only inspects Deployments, never Pods.',
              why: 'Kyverno matches Pods and also auto-generates rules for controllers, so this is not the reason.',
            },
            {
              text: 'ECR strips signatures when pulling.',
              why: 'Signatures are stored as OCI artifacts in the registry and are not stripped; the issue is in policy mode.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'flag-supply-chain-4',
          kind: 'open',
          bridge: 'Good. What if the pipeline itself is the thing that gets compromised?',
          interviewer:
            'Suppose an attacker gets write access to a feature branch or a third-party action in your workflow. What stops them from shipping a malicious image?',
          modelAnswer:
            "Several layers, none sufficient alone. The IAM trust policy conditions on the **subject claim**, so only my main branch workflow can assume the push role. A feature branch workflow cannot, which also means a signature minted by it fails the admission policy that pins the workflow identity to main.\n\nFor third-party actions I pin to a full commit SHA rather than a mutable tag, give the workflow the minimum `permissions`, and keep the job that holds `id-token: write` small. I would also use a protected environment with required reviewers for the production deploy step.\n\nOn the cluster side, the signature check proves where the image was built, not that the code is benign, so I add an SBOM, vulnerability scanning with a defined severity gate, and a PR review requirement on main.\n\nWhat I would be upfront about: if an attacker can merge to main, they can ship anything signed. That is why branch protection and review matter as much as the crypto. Signing moves trust from the registry to the build identity, and it is only as strong as that identity's access controls.",
          keyPoints: [
            'Trust policy conditions on repo and branch claims',
            'Admission pins the signer identity, not just a valid signature',
            'Pins third-party actions to SHAs and minimizes permissions',
            'Protected environments and branch protection',
            'Acknowledges the limits of signing',
          ],
        },
      ],
      takeaway:
        'The chain of trust is OIDC identity, digest-pinned signature, and admission verification of that exact identity. Signing proves provenance, not safety, so pair it with scanning and access controls.',
    },

    // ───────────────────────── 6. Terraform ─────────────────────────
    {
      id: 'flag-terraform',
      title: 'Terraform modules, state, policy checks and drift',
      level: 'core',
      setup:
        'The interviewer asks how you structured the infrastructure code and how you stop it from rotting or being changed by hand.',
      steps: [
        {
          id: 'flag-terraform-1',
          kind: 'open',
          interviewer:
            'How did you structure your Terraform for the VPC and the cluster, and how do you keep state safe when more than one person or pipeline applies?',
          modelAnswer:
            "I split it into small modules with narrow interfaces: a network module for the multi-AZ VPC, an EKS module, and separate stacks per environment. Each stack has its own state, so the blast radius of a bad apply is one environment and one layer, not everything. The network stack exports subnet IDs and the cluster stack reads them, either through remote state outputs or, preferably, through data sources so stacks are less tightly coupled.\n\nState lives in S3 with encryption and versioning on, and locking so two applies cannot race. Older setups use a DynamoDB lock table, and recent Terraform versions also offer native S3 locking, so I would check which your version supports. Access to the state bucket is least privilege, because state can contain secrets.\n\nPlans run on pull request and the saved plan is applied after approval, so what was reviewed is what runs. The trade-off of many small stacks is cross-stack dependency ordering. I accepted it because a single giant state file makes every plan slow and every mistake large. I measured plan time before and after the split, for instance X minutes to Y.",
          keyPoints: [
            'Small modules with narrow interfaces',
            'Per-environment and per-layer state for blast radius',
            'Remote state with encryption, versioning and locking',
            'Plan on PR, apply the reviewed plan',
            'Acknowledges cross-stack coupling as a cost',
          ],
          code: {
            lang: 'hcl',
            caption: 'VPC module call: three AZs, private and public subnets.',
            source: L(
              'module "vpc" {',
              '  source = "./modules/vpc"',
              '',
              '  name = "flagship"',
              '  cidr = "10.0.0.0/16"',
              '  azs  = ["eu-west-1a", "eu-west-1b", "eu-west-1c"]',
              '}',
            ),
          },
        },
        {
          id: 'flag-terraform-2',
          kind: 'code-bug',
          bridge: 'Here is a backend block from an early commit. What should a reviewer flag?',
          interviewer: 'Click the line that is a security problem.',
          code: {
            lang: 'hcl',
            source: L(
              'terraform {',
              '  backend "s3" {',
              '    bucket         = "flagship-tfstate-123456789012"',
              '    key            = "prod/network/terraform.tfstate"',
              '    region         = "eu-west-1"',
              '    encrypt        = false',
              '    dynamodb_table = "flagship-tf-locks"',
              '  }',
              '}',
            ),
          },
          bugLines: [6],
          explanation:
            'State files can contain secrets and sensitive attributes in plaintext, so encryption at rest must be on, alongside bucket versioning and tight access. The lock table is correct.',
          fixedSource: L(
            'terraform {',
            '  backend "s3" {',
            '    bucket         = "flagship-tfstate-123456789012"',
            '    key            = "prod/network/terraform.tfstate"',
            '    region         = "eu-west-1"',
            '    encrypt        = true',
            '    dynamodb_table = "flagship-tf-locks"',
            '  }',
            '}',
          ),
        },
        {
          id: 'flag-terraform-3',
          kind: 'code-fill',
          bridge: 'Good catch. You mentioned drift detection. How does it run?',
          interviewer: 'Fill in the flag that makes terraform plan signal drift through its exit code.',
          lang: 'bash',
          template: L(
            '#!/usr/bin/env bash',
            'set +e',
            'terraform plan -input=false -___ -out=drift.tfplan',
            'code=$?',
            '[ "$code" -eq ___ ] && echo "drift detected" && exit 1',
            'exit 0',
          ),
          blanks: [['detailed-exitcode'], ['2']],
          explanation:
            'With -detailed-exitcode, terraform plan exits 0 for no changes, 1 for an error, and 2 when changes are present. Run this on a schedule and alert on 2. Note that a real script should also treat exit code 1 as a failure rather than success.',
        },
        {
          id: 'flag-terraform-4',
          kind: 'mcq',
          bridge: 'Last piece: the policy checks.',
          interviewer:
            'Where is the most effective place to run policy-as-code checks such as no public S3 buckets or required tags?',
          options: [
            {
              text: 'On the plan output in the pull request, before apply, with a hard failure on violations.',
              why: 'Checking the plan (for example as JSON with a policy engine or scanner) catches the issue before anything is created, at the cheapest point.',
            },
            {
              text: 'Only in a weekly audit of the AWS console.',
              why: 'A weekly audit finds violations after they exist, which is detection, not prevention.',
            },
            {
              text: 'Only at runtime inside the cluster.',
              why: 'Cluster admission cannot see AWS resources created by Terraform outside Kubernetes.',
            },
            {
              text: 'In the README as team guidance.',
              why: 'Documentation is not enforcement; people and agents will forget or skip it.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Small stacks bound blast radius, encrypted locked remote state protects secrets, plan-time policy checks prevent violations and scheduled plans detect drift. State the trade-off: more stacks, more wiring.',
    },

    // ───────────────────────── 7. SLOs and observability ─────────────────────────
    {
      id: 'flag-slo-obs',
      title: 'SLOs, burn-rate alerts and OpenTelemetry',
      level: 'core',
      setup:
        'You claim end-to-end observability and defined SLOs. The interviewer wants to see that the alerting is principled, not a pile of threshold alerts.',
      steps: [
        {
          id: 'flag-slo-obs-1',
          kind: 'open',
          interviewer:
            'You say you defined SLOs and burn-rate alerts. Pick one service. What is the SLI, the target, and why alert on burn rate rather than on error rate crossing a threshold?',
          modelAnswer:
            "For the order API the SLI is the proportion of valid requests that return a non-5xx response within a latency bound, measured at the load balancer or in the service. The target is 99.9 percent over 30 days, which gives an error budget of roughly 43 minutes of full outage equivalent.\n\nI alert on **burn rate**, how fast I am consuming that budget, because a static threshold has the wrong trade-off. A low threshold pages on brief blips that cost almost nothing, and a high one misses a slow bleed that exhausts the budget over days. With multi-window, multi-burn-rate alerts, a fast burn like 14.4 times over one hour and five minutes pages immediately, and a slower burn over six hours tickets or pages less urgently. The short window makes the alert reset quickly after recovery.\n\nThe trade-off is more configuration and having to explain it to the team. I record the alert tuning in the repo and review how many pages were actionable, for instance X pages in a month with Y false positives. The same SLI also drives the canary analysis, so release safety and paging agree.",
          keyPoints: [
            'SLI defined as good events over valid events, with a latency bound',
            'Target and error budget stated in time',
            'Burn rate pages on budget consumption, not raw blips',
            'Multi-window alerts for fast and slow burns',
            'Reuses the SLI for canary analysis',
          ],
        },
        {
          id: 'flag-slo-obs-2',
          kind: 'mcq',
          bridge: "That's the framing. Let me check the arithmetic.",
          interviewer:
            'With a 99.9 percent availability SLO over 30 days, roughly how much downtime does the error budget allow?',
          options: [
            {
              text: 'About 43 minutes',
              why: '0.1 percent of 30 days (43,200 minutes) is about 43 minutes.',
            },
            {
              text: 'About 7 hours',
              why: 'That is closer to a 99 percent target over 30 days, an order of magnitude more budget.',
            },
            {
              text: 'About 4 minutes',
              why: 'That roughly matches 99.99 percent, a stricter target than the one stated.',
            },
            {
              text: 'About 1 minute',
              why: 'That would be near 99.998 percent, far stricter than 99.9.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'flag-slo-obs-3',
          kind: 'code-fill',
          bridge: 'Show me the fast-burn rule.',
          interviewer: 'Fill in the burn-rate multiplier and the long window for the classic fast-burn page.',
          lang: 'yaml',
          template: L(
            '- alert: OrdersFastBurn',
            '  expr: |',
            '    (sum(rate(http_requests_total{service="orders",code=~"5.."}[5m])) / sum(rate(http_requests_total{service="orders"}[5m]))) > (___ * 0.001)',
            '    and',
            '    (sum(rate(http_requests_total{service="orders",code=~"5.."}[___])) / sum(rate(http_requests_total{service="orders"}[___]))) > (14.4 * 0.001)',
            '  labels:',
            '    severity: page',
          ),
          blanks: [['14.4'], ['1h'], ['1h']],
          explanation:
            'A burn rate of 14.4 sustained for one hour consumes about 2 percent of a 30-day budget, the classic fast-burn page from the SRE workbook. The 0.001 is the allowed error ratio for a 99.9 percent SLO. Pair a long window with a short one so the alert clears quickly after recovery.',
        },
        {
          id: 'flag-slo-obs-4',
          kind: 'open',
          bridge: 'Good. And the tracing part of OpenTelemetry end to end?',
          interviewer:
            'How did you make tracing actually work across the frontend, two services, the queue and the database, and what broke along the way?',
          modelAnswer:
            "I instrumented each service with the OpenTelemetry SDK and sent OTLP to a Collector, which batches, samples and exports to the tracing backend, with metrics and logs sharing resource attributes like service name and version. The browser starts a trace and propagates the W3C `traceparent` header on API calls.\n\nWhat broke was the queue. HTTP propagation is automatic, but a message published through the outbox has no request in flight, so the trace was cut in half. I fixed it by storing the `traceparent` in the outbox row and having the relay inject it into the message headers, then the consumer extracts it as the parent or a link. Without that, async flows look like unrelated traces.\n\nThe second lesson was sampling and cost. Full sampling was fine at test volume, but I would use tail sampling at the Collector to keep errors and slow traces and sample the rest, and I would say that costs memory and needs all spans of a trace to reach the same Collector.\n\nThe payoff I can quote: the time to find a root cause in the game day dropped from X minutes to Y once traces linked the outbox hop.",
          keyPoints: [
            'SDK to Collector over OTLP, with shared resource attributes',
            'W3C trace context propagated from the browser',
            'Async hop needs explicit context carried through the outbox',
            'Sampling strategy and its costs',
            'Ties observability to a measured debugging improvement',
          ],
          code: {
            lang: 'typescript',
            caption: 'Relay injects the stored trace context into message headers.',
            source: L(
              "import { context, propagation, ROOT_CONTEXT } from '@opentelemetry/api'",
              '',
              'export function publishWithTrace(row: OutboxRow, bus: Bus): Promise<void> {',
              '  const headers: Record<string, string> = {}',
              '  const parent = propagation.extract(ROOT_CONTEXT, { traceparent: row.traceparent })',
              '  context.with(parent, () => propagation.inject(context.active(), headers))',
              '  return bus.publish(row.topic, row.payload, headers)',
              '}',
            ),
          },
        },
      ],
      takeaway:
        'Define the SLI, set a target, derive an error budget in minutes and page on burn rate with two windows. Trace context must be carried deliberately across async hops such as the outbox.',
    },

    // ───────────────────────── 8. Security ─────────────────────────
    {
      id: 'flag-security',
      title: 'Default-deny, secrets rotation and the threat model',
      level: 'deep',
      setup:
        'The interviewer moves to cluster and application security and tests whether your controls are real or decorative.',
      steps: [
        {
          id: 'flag-security-1',
          kind: 'open',
          interviewer:
            'You list default-deny NetworkPolicies and External Secrets. If an attacker lands in one of your pods, what can they reach, and how did you check?',
          modelAnswer:
            "That is the question default-deny exists to answer. In each namespace I apply a policy that selects all pods and denies ingress and egress, then add explicit allows: frontend to the API, the API to Postgres and Redis, and egress to DNS and the OTel Collector. A compromised pod can reach only what its own policy allows, so lateral movement is bounded.\n\nI checked rather than assumed. A test pod tries connections that must fail and ones that must succeed, and the check runs in CI against a kind cluster. I would also note that NetworkPolicies need a CNI that enforces them, and the default AWS VPC CNI needs network policy support enabled in recent versions, so I verified enforcement actually works, not just that the YAML applied.\n\nFor secrets, **External Secrets** syncs from AWS Secrets Manager using IRSA or Pod Identity, so no secret sits in Git. Rotation happens in Secrets Manager and the operator refreshes the Kubernetes Secret on an interval. The gap I would admit is that pods reading a Secret as an environment variable need a restart to see a rotated value, so I mount as files or use a reloader.\n\nResidual risk goes in the threat model.",
          keyPoints: [
            'Default-deny for ingress and egress with explicit allows',
            'Verifies enforcement with tests, not just applied YAML',
            'Knows the CNI must enforce NetworkPolicy',
            'Secrets come from a store via workload identity, not Git',
            'Names the rotation gap with environment variables',
          ],
          code: {
            lang: 'yaml',
            caption: 'Default-deny for a namespace.',
            source: L(
              'apiVersion: networking.k8s.io/v1',
              'kind: NetworkPolicy',
              'metadata:',
              '  name: default-deny',
              '  namespace: orders',
              'spec:',
              '  podSelector: {}',
              '  policyTypes: [Ingress, Egress]',
            ),
          },
        },
        {
          id: 'flag-security-2',
          kind: 'code-bug',
          bridge: 'A teammate wrote this default-deny. Does it deny?',
          interviewer: 'Click the line that defeats the policy.',
          code: {
            lang: 'yaml',
            source: L(
              'apiVersion: networking.k8s.io/v1',
              'kind: NetworkPolicy',
              'metadata:',
              '  name: default-deny',
              '  namespace: orders',
              'spec:',
              '  podSelector: {}',
              '  ingress: [{}]',
            ),
          },
          bugLines: [8],
          explanation:
            'An ingress rule containing an empty entry matches all sources, so it allows all ingress, the opposite of default-deny. A deny-all policy lists the policyTypes and omits the rules, as in policyTypes: [Ingress, Egress].',
          fixedSource: L(
            'apiVersion: networking.k8s.io/v1',
            'kind: NetworkPolicy',
            'metadata:',
            '  name: default-deny',
            '  namespace: orders',
            'spec:',
            '  podSelector: {}',
            '  policyTypes: [Ingress, Egress]',
          ),
        },
        {
          id: 'flag-security-3',
          kind: 'oneword',
          bridge: 'Good. Now the document that ties the controls to the risks.',
          interviewer:
            'What structured methodology, with categories like spoofing, tampering and repudiation, did you use to organise your threat model?',
          accepted: ['STRIDE'],
          explanation:
            'STRIDE (spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege) is a common way to walk each component and trust boundary and ask what can go wrong.',
        },
        {
          id: 'flag-security-4',
          kind: 'open',
          bridge: 'Tell me what the threat model actually changed.',
          interviewer:
            'Did writing the threat model change anything in the system, or was it a document for the portfolio?',
          modelAnswer:
            "It changed three things, which is how I judge whether a threat model was worth writing. I drew the data flow diagram with trust boundaries: browser to ingress, ingress to services, services to Postgres, and the CI pipeline to the registry and cluster. Walking STRIDE per boundary surfaced real gaps.\n\nFirst, the Redis instance had no authentication inside the cluster and was reachable from any pod, which is information disclosure and tampering. I fixed it with a NetworkPolicy and a password from External Secrets. Second, the idempotency key table could be abused for replay with a different body, so I store a hash of the request and reject a key reused with a different payload. Third, the CI pipeline was the highest-value target, which is why I pinned actions by SHA and scoped the OIDC trust policy.\n\nI also listed what I accepted: for instance no mutual TLS between pods, because the cluster is single-tenant and a mesh was out of scope, recorded as a known risk with an owner and a revisit trigger.\n\nSo the document produced code and policy changes, and a short list of consciously accepted risks, which I would present in that order.",
          keyPoints: [
            'Builds a data flow diagram with trust boundaries',
            'Gives concrete findings that led to changes',
            'Treats the CI pipeline as a target',
            'Records accepted risks with rationale',
          ],
        },
      ],
      takeaway:
        'Show that controls are verified, not just declared: tests that must fail, a CNI that enforces, secrets that rotate. A threat model earns its place when it changes the system and records accepted risk.',
    },

    // ───────────────────────── 9. Failure stories ─────────────────────────
    {
      id: 'flag-failure',
      title: 'Game day, postmortem and failure stories',
      level: 'deep',
      setup:
        'The interviewer asks for a time something went wrong. Because the flagship is a system you operated and deliberately broke, you can answer with evidence. Numbers below are examples only.',
      steps: [
        {
          id: 'flag-failure-1',
          kind: 'open',
          interviewer:
            "Tell me about a failure in your project. What broke, how did you find out, and what did you change?",
          modelAnswer:
            "In a game day I killed a node under load and expected the orders service to ride through it. Instead, error rate rose for several minutes. The situation was a node loss during a k6 test; my task was to confirm the SLO held; the action was to read the traces and metrics rather than guess.\n\nThe root cause was layered. Pods had no anti-affinity, so most replicas of the API were on the lost node, and the readiness probe was too lenient, so traffic kept flowing to pods that could not get a database connection from an exhausted pool. The connection pool was sized per pod without regard to Postgres max connections, so the reschedule storm opened too many connections.\n\nI fixed it with topology spread constraints, a PodDisruptionBudget, a pooler in front of Postgres, and a readiness check that includes the database. I re-ran the same experiment and, for instance, the error rate stayed under X percent with recovery in Y seconds.\n\nI wrote this as a blameless postmortem with a timeline, impact, contributing factors and dated action items. The lesson I would highlight: the failure was a combination of reasonable defaults, not one mistake.",
          keyPoints: [
            'Structured as situation, action, result',
            'Finds the cause through evidence from metrics and traces',
            'Identifies layered contributing factors, not one culprit',
            'Re-runs the experiment to prove the fix',
            'Produces a blameless postmortem with action items',
          ],
          code: {
            lang: 'yaml',
            caption: 'Spread replicas so one node loss cannot take most of them.',
            source: L(
              'topologySpreadConstraints:',
              '  - maxSkew: 1',
              '    topologyKey: topology.kubernetes.io/zone',
              '    whenUnsatisfiable: ScheduleAnyway',
              '    labelSelector:',
              '      matchLabels:',
              '        app: orders',
            ),
          },
        },
        {
          id: 'flag-failure-2',
          kind: 'mcq',
          bridge: 'Good. Which action item would you rank highest from that postmortem?',
          interviewer:
            'Which of these is the best action item to come out of a blameless postmortem?',
          options: [
            {
              text: "'Engineer X will be more careful with node changes.'",
              why: 'It blames a person and prescribes vigilance, which does not change the system and will not prevent recurrence.',
            },
            {
              text: "'Add a pod anti-affinity rule and a CI test that kills a node, owned by the platform team, due in two weeks.'",
              why: 'It changes the system, is verifiable, has an owner and a date, and addresses the contributing factor.',
            },
            {
              text: "'Be more careful in general.'",
              why: 'It is vague and unmeasurable, so no one can tell whether it was done.',
            },
            {
              text: "'Write more documentation.'",
              why: 'It has no owner, no scope and no link to the failure, so it will not be tracked or tested.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'flag-failure-3',
          kind: 'oneword',
          bridge: 'Fine. What do you call the practice of the game day itself?',
          interviewer:
            'What is the discipline of deliberately injecting failures into a system to verify it can withstand them?',
          accepted: ['chaos engineering', 'chaos', 'fault injection', 'chaos testing'],
          explanation:
            'Chaos engineering runs controlled experiments with a stated steady-state hypothesis, a limited blast radius and an abort condition, so you learn about weaknesses before an incident does.',
        },
        {
          id: 'flag-failure-4',
          kind: 'open',
          bridge: 'Last on this: what did you get wrong that you only found late?',
          interviewer:
            'Tell me about a mistake that was entirely yours, and how you handled it.',
          modelAnswer:
            "I will give one that was mine. I set up the burn-rate alert thresholds once and did not test the alert end to end. During the game day, the fast-burn alert did not fire because the metric label I filtered on, `code`, was renamed to `status_code` by an OpenTelemetry semantic-convention change in my instrumentation. The dashboard looked fine because it used a different query.\n\nI found it because I wrote down the expected detection time before the experiment, and the pager stayed silent. That is the benefit of a hypothesis: the silence was evidence.\n\nI took ownership in the postmortem without drama: what I assumed, what I did not verify, and the fix. The fix was systemic, not 'be more careful'. I added a synthetic alert test that injects errors in a staging environment and asserts the alert fires, plus a recording rule so the alert and the dashboard share one definition.\n\nWhat I would say to an interviewer is that I am not looking for a story where nothing went wrong. I want to show I find my own errors quickly, say so plainly, and turn them into a check that makes the same mistake impossible to repeat quietly.",
          keyPoints: [
            'Owns the mistake plainly without blaming',
            'Found it because a prediction was written beforehand',
            'Fix is a systemic check, not a promise to be careful',
            'Alert and dashboard share one definition',
          ],
        },
      ],
      takeaway:
        'Tell failure stories as situation, action, result with evidence, layered causes and a systemic fix. Blameless action items have an owner, a date and change the system.',
    },

    // ───────────────────────── 10. App correctness ─────────────────────────
    {
      id: 'flag-app-retries',
      title: 'Idempotency, retries and OAuth2 login',
      level: 'core',
      setup:
        'The interviewer returns to the application layer: how clients can safely retry, and how users log in to the React frontend.',
      steps: [
        {
          id: 'flag-app-retries-1',
          kind: 'open',
          interviewer:
            'A client times out while creating an order and retries. How does your API make sure the customer is not charged twice?',
          modelAnswer:
            "The client sends an **Idempotency-Key** header, a UUID generated once per logical operation and reused across retries. The server stores the key with a hash of the request body in a table with a unique constraint, in the same transaction as the order. On a retry with the same key, the insert conflicts, so I return the stored response instead of creating a second order.\n\nTwo details matter. If the same key arrives with a different body, that is a client bug, so I reject it with a 422 or 409. And concurrent duplicates are handled by the unique constraint, not by a check-then-insert, which would race.\n\nThe trade-off is storage and expiry: keys are kept for a window, for instance 24 hours, then purged. I also decide what to store, the status code and body, so replays are byte-identical.\n\nI tested this by sending the same request many times in parallel and asserting one order row exists. A result I would quote: N concurrent duplicates, one order, N minus one replays.",
          keyPoints: [
            'Client-generated key reused across retries',
            'Unique constraint, not check-then-insert',
            'Stores the request hash and rejects key reuse with a different body',
            'Replays the stored response',
            'Expiry window and a concurrency test',
          ],
          code: {
            lang: 'python',
            caption: 'FastAPI handler: the key insert and the order share one transaction.',
            source: L(
              '@app.post("/orders", status_code=201)',
              'async def create_order(body: OrderIn, idempotency_key: str = Header(...), db=Depends(get_db)):',
              '    async with db.transaction():',
              '        claimed = await db.fetchval(',
              '            "INSERT INTO idempotency_keys (key, request_hash) VALUES ($1, $2) "',
              '            "ON CONFLICT DO NOTHING RETURNING key",',
              '            idempotency_key, hash_body(body),',
              '        )',
              '        if claimed is None:',
              '            return await replay_stored_response(db, idempotency_key, hash_body(body))',
              '        order = await insert_order_and_outbox(db, body)',
              '        await store_response(db, idempotency_key, order)',
              '    return order',
            ),
          },
        },
        {
          id: 'flag-app-retries-2',
          kind: 'code-bug',
          bridge: 'Now the client side. This retry helper is in the frontend gateway. What is wrong with it?',
          interviewer: 'Click the line that can cause a retry storm.',
          code: {
            lang: 'typescript',
            source: L(
              'async function withRetry<T>(fn: () => Promise<T>, max = 5): Promise<T> {',
              '  for (let attempt = 0; ; attempt++) {',
              '    try { return await fn() } catch (err) {',
              '      if (attempt >= max) throw err',
              '      await sleep(100 * 2 ** attempt)',
              '    }',
              '  }',
              '}',
            ),
          },
          bugLines: [5],
          explanation:
            'Exponential backoff without jitter makes all clients that failed together retry at the same instants, producing synchronized spikes against a recovering dependency. Add random jitter, for example a random delay between zero and the exponential cap.',
          fixedSource: L(
            'async function withRetry<T>(fn: () => Promise<T>, max = 5): Promise<T> {',
            '  for (let attempt = 0; ; attempt++) {',
            '    try { return await fn() } catch (err) {',
            '      if (attempt >= max) throw err',
            '      await sleep(Math.random() * 100 * 2 ** attempt)',
            '    }',
            '  }',
            '}',
          ),
        },
        {
          id: 'flag-app-retries-3',
          kind: 'mcq',
          bridge: 'Right. Now login.',
          interviewer:
            'Your React single-page app signs users in with OAuth2. Which flow is the current recommendation for a public browser client?',
          options: [
            {
              text: 'Implicit flow, returning the access token in the URL fragment',
              why: 'The implicit flow exposes tokens in browser history and referrers and is discouraged in current OAuth security guidance.',
            },
            {
              text: 'Authorization code flow with PKCE',
              why: 'The code is exchanged with a one-time verifier, so an intercepted code is useless, and no client secret is needed in a public client.',
            },
            {
              text: 'Resource owner password credentials, with the app collecting the password',
              why: 'It trains users to type credentials into clients and bypasses the identity provider, so it is deprecated.',
            },
            {
              text: 'Client credentials flow with a secret in the bundle',
              why: 'Any secret shipped in frontend code is public, and client credentials is for machine-to-machine access, not user login.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'flag-app-retries-4',
          kind: 'open',
          bridge: 'And where do the tokens live?',
          interviewer:
            'Where does your frontend store the tokens, and what is the trade-off you accepted?',
          modelAnswer:
            "There are two defensible designs and I would describe both and what I picked. Storing access tokens in `localStorage` is simple but any XSS can read them. Keeping them only in memory limits exposure but means a refresh logs the user out unless you silently renew.\n\nThe design I prefer is a small backend-for-frontend: the BFF performs the authorization code flow with PKCE, keeps tokens server-side, and gives the browser an **HttpOnly, Secure, SameSite cookie** session. The SPA never sees a token, so XSS cannot steal one, although it can still make requests as the user while the page is compromised. The costs are a stateful session store, which I put in Redis, and CSRF protection, since cookies are sent automatically. SameSite plus a CSRF token or custom header handles that.\n\nFor refresh tokens I use rotation with reuse detection if the provider supports it, and short access token lifetimes. I validate the ID token's issuer, audience and nonce, and APIs validate the access token's signature, issuer, audience and expiry.\n\nI would measure session lookup latency and the login success rate, and test the CSRF defence with a cross-site form.",
          keyPoints: [
            'Compares localStorage, in-memory and BFF cookie storage',
            'Chooses based on XSS exposure with its CSRF cost',
            'Authorization code with PKCE, validated ID token claims',
            'Short-lived access tokens and refresh rotation',
            'Redis session store as the cost of the BFF',
          ],
        },
      ],
      takeaway:
        'Idempotency keys with a unique constraint make retries safe, backoff needs jitter, and a BFF with PKCE and cookie sessions keeps tokens out of reach of frontend XSS at the cost of server-side session state.',
    },

    // ───────────────────────── 11. Load tests and cost ─────────────────────────
    {
      id: 'flag-load-cost',
      title: 'Load tests, cost report and measured results',
      level: 'warmup',
      setup:
        'The interviewer asks how you know the system performs, and what it costs to run. They are checking that your numbers have method behind them. Values here are placeholders.',
      steps: [
        {
          id: 'flag-load-cost-1',
          kind: 'open',
          interviewer:
            "You mention load-test results. How did you design the test, and how do I know the number means anything?",
          modelAnswer:
            "I started from a question, not a tool: can checkout hold p99 under a stated bound at the expected peak, and where does it break first? I defined peak from a traffic model, for instance N requests per second with a realistic mix of reads and writes, against an environment with the same instance types, resource limits and database size as production, populated with realistic data volume.\n\nI used **k6** with an open workload model, constant arrival rate, because closed-loop users slow down when the server slows and hide overload. I ran a ramp to find the knee, then a soak at peak, and recorded p50, p95, p99, error rate, CPU, connection pool use and Postgres wait events.\n\nThe method matters more than the headline. I warmed up first, ran each test multiple times, changed one variable at a time, and kept the raw outputs in the repo. The finding I would quote: the first bottleneck was the database connection pool, not CPU, and after the change, p99 moved from X to Y ms at the same rate.\n\nI also state limits: single region, synthetic data, no noisy neighbours.",
          keyPoints: [
            'Starts from a question and a traffic model',
            'Production-like environment and data volume',
            'Open workload model, constant arrival rate',
            'Changes one variable at a time and repeats runs',
            'States the limits of the test honestly',
          ],
        },
        {
          id: 'flag-load-cost-2',
          kind: 'code-fill',
          bridge: 'Show me how a regression fails the build.',
          interviewer: 'Fill in the metric name and the failure-rate threshold in this k6 options block.',
          lang: 'typescript',
          template: L(
            'export const options = {',
            '  scenarios: {',
            '    peak: { executor: "constant-arrival-rate", rate: 200, timeUnit: "1s", duration: "10m", preAllocatedVUs: 100 },',
            '  },',
            '  thresholds: {',
            "    ___: ['p(99)<300'],",
            "    http_req_failed: ['rate<___'],",
            '  },',
            '}',
          ),
          blanks: [['http_req_duration'], ['0.01', '0.001', '.01', '.001']],
          explanation:
            'k6 thresholds attach pass or fail conditions to built-in metrics: http_req_duration for latency percentiles and http_req_failed for the error rate. If a threshold fails, k6 exits non-zero, so CI can gate on it. The rate and numbers here are examples.',
        },
        {
          id: 'flag-load-cost-3',
          kind: 'mcq',
          bridge: 'Good. Now the bill.',
          interviewer:
            'Your cost report shows NAT gateway data processing as a large line item for a cluster that pulls many images. What is the best first fix?',
          options: [
            {
              text: 'Add VPC endpoints for ECR and S3 so image pulls avoid the NAT path.',
              why: 'Gateway and interface endpoints keep that traffic inside AWS and off NAT data processing, usually with a small endpoint cost.',
            },
            {
              text: 'Disable image scanning.',
              why: 'Scanning does not drive NAT data volume, and removing it harms the security posture for no cost benefit.',
            },
            {
              text: 'Move all workloads to a single availability zone.',
              why: 'That sacrifices the multi-AZ resilience you built the project to demonstrate and does not address the data path.',
            },
            {
              text: 'Set pods to always pull images with larger sizes.',
              why: 'Larger images and extra pulls would increase data transferred, the opposite of the goal.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'flag-load-cost-4',
          kind: 'open',
          bridge: "That's sensible. Close it out with how you present the cost story.",
          interviewer:
            'If I asked for the one-page cost report, what would be on it, and how do you tie cost to reliability decisions?',
          modelAnswer:
            "One page, four parts. First, a table of monthly cost by component: compute, database, NAT and data transfer, load balancers, observability, storage, with the share of each. For instance, compute might be a plurality and observability a surprising double-digit share.\n\nSecond, **unit cost**, such as cost per thousand orders, because a total without a denominator hides whether efficiency improved as load grew.\n\nThird, the decisions and their trade-offs: Spot for stateless pods with a baseline, multi-AZ for Postgres even though it doubles that line, retention limits on logs and traces, and sampling. For each I note what reliability I traded and how I verified the SLO still held. I would not claim a saving unless the load test and the burn rate agreed.\n\nFourth, what I deliberately did not optimise: a single NAT per AZ for resilience rather than one shared NAT. That is a conscious cost of availability.\n\nThe point is that cost is a design constraint with trade-offs, recorded alongside the ADRs, and I can say it went from X to Y dollars per month at the same p99.",
          keyPoints: [
            'Cost by component with shares',
            'Unit cost, not just the total',
            'Each saving paired with its reliability trade-off and verification',
            'Names costs accepted on purpose, like multi-AZ',
          ],
          code: {
            lang: 'text',
            caption: 'Skeleton of the cost report (all values are examples).',
            source: L(
              'Component        $/month   share   note',
              'Compute (EKS)    X         ..      Spot baseline + on-demand',
              'Postgres (HA)    X         ..      multi-AZ, accepted',
              'NAT + transfer   X         ..      VPC endpoints added',
              'Observability    X         ..      tail sampling, 14d retention',
              'Unit cost        X per 1,000 orders',
            ),
          },
        },
      ],
      takeaway:
        'Back every performance and cost claim with method: a traffic model, an open workload, repeat runs, unit cost, and a verified SLO after each saving. Name what you accepted on purpose.',
    },
  ],
}
