import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'platform-eng',
  number: 19,
  title: 'Internal developer platforms',
  tier: 'Tier 4 · Platform engineering',
  emoji: '🧭',
  blurb: 'Golden paths, Backstage, self-service infra.',
  chains: [
    // ───────────────────────── 1. Platform as a product ─────────────────────────
    {
      id: 'plat-product',
      title: 'Platform as a product',
      level: 'warmup',
      setup:
        "You are interviewing for a staff platform engineer role. The interviewer's last platform team shipped a technically excellent deployment system that nobody used.",
      steps: [
        {
          id: 'plat-product-1',
          kind: 'open',
          interviewer:
            "We built a great internal deploy tool and eighteen months later only two of forty teams use it. You're joining to fix that. What do you do in your first month?",
          modelAnswer:
            "I would treat it as a product failure, not an engineering failure. First I talk to developers, not to the platform team: a dozen interviews across the teams that adopted, the ones that tried and left, and the ones that never looked. I want to know what job they were trying to get done and what made the tool lose to their own scripts.\n\nSecond, I get baseline numbers: how long it takes a new service to reach production today, what share of services use the tool, and where people drop off in onboarding. Without a baseline I can't tell whether anything I change helps.\n\nThen I pick one painful, frequent workflow, usually creating a new service or deploying it, and make the platform the obviously easiest way to do it, rather than building more features. I would also assign a named contact per team and publish a short roadmap with what we won't do.\n\nI would measure adoption rate, time to first deploy, and a quarterly satisfaction survey. The recommendation is to earn adoption with a better experience before ever considering a mandate.",
          keyPoints: [
            'Frames low adoption as a product problem and starts with user research',
            'Establishes a baseline such as adoption rate and time to first deploy',
            'Picks one high-frequency pain point instead of broad features',
            'Prefers pull (better experience) over push (mandate)',
            'Plans ongoing feedback through a roadmap and named contacts',
          ],
        },
        {
          id: 'plat-product-2',
          kind: 'mcq',
          bridge: 'Fair. Teams who left tell you the most, so let me ask about the numbers you would look at.',
          interviewer:
            'Six months in, weekly active users of the platform CLI are up 40 percent, but the number of services deployed through it is flat. What is the most likely reading?',
          options: [
            {
              text: 'The platform is succeeding, because usage is up.',
              why: 'Activity is a vanity signal here. Users trying the tool without it landing real deployments suggests friction at the step that matters.',
            },
            {
              text: 'People are exploring or hitting a blocker before the deploy step, so the funnel needs investigating.',
              why: 'Rising entry with flat completion points to a drop-off somewhere in the journey. Instrument each step and interview people who stalled.',
            },
            {
              text: 'The deploy tool must be technically broken.',
              why: 'Possible, but jumping to a technical cause skips the evidence. It could equally be missing docs, permissions, or an unsupported language.',
            },
            {
              text: 'The platform needs a mandate to force deployments through it.',
              why: 'A mandate treats the symptom and trades goodwill for compliance. You still do not know what the blocker is.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-product-3',
          kind: 'oneword',
          bridge: 'Agreed, funnel first. A quick vocabulary check before the next question.',
          interviewer:
            'Platforms fail far more often from a lack of what, than from technical flaws?',
          accepted: ['adoption', 'user adoption', 'uptake'],
          explanation:
            'An internal platform has no market forcing people onto it, and developers can route around it. If the experience is not clearly better than the alternative, adoption stalls however good the architecture is.',
        },
        {
          id: 'plat-product-4',
          kind: 'open',
          bridge: 'Right. Now suppose you have adoption data and a senior director asks you to make the platform mandatory.',
          interviewer:
            'When, if ever, would you support mandating the platform, and how would you do it?',
          modelAnswer:
            "I would mandate only the parts where the organisation has a real compliance or risk reason, and only after the paved path is demonstrably easier than the alternative. For example, every service must register ownership metadata and pass image scanning. Those are non-negotiable guardrails. How a team builds its pipeline or structures its repo is not.\n\nI'd make the mandatory part as invisible as possible: baked into the golden path templates and enforced by admission policy, so complying is the default and not extra work. I'd give a dated migration plan, help migrate the first few teams myself, and publish an exception process so a team with a legitimate need isn't blocked.\n\nThe risk of a blanket mandate is that you lose the feedback signal. If everyone must use you, low satisfaction no longer shows up as low adoption, it shows up as resentment and shadow tooling. So I'd keep tracking satisfaction and time to first deploy even after a mandate.\n\nMy recommendation is mandate outcomes (ownership, scanning, audit), and compete on experience for everything else.",
          keyPoints: [
            'Mandates outcomes with real risk or compliance justification, not implementation details',
            'Makes the compliant path the default through templates and admission policy',
            'Provides migration help and an exception process',
            'Notes that mandates hide the adoption signal, so keeps measuring satisfaction',
          ],
        },
      ],
      takeaway:
        'Treat developers as customers: research, baseline, one painful workflow, and earn adoption. Mandate outcomes you must enforce, and keep competing on experience for the rest.',
    },

    // ───────────────────────── 2. Golden paths ─────────────────────────
    {
      id: 'plat-golden',
      title: 'Golden paths and escape hatches',
      level: 'warmup',
      setup:
        'The interviewer wants to hear how you would define a paved road for a company that currently has every team building services their own way.',
      steps: [
        {
          id: 'plat-golden-1',
          kind: 'open',
          interviewer:
            'What is a golden path, and what exactly should a new service get on day one? Also, how do you stop it becoming a straitjacket?',
          modelAnswer:
            "A golden path is an opinionated, supported way to do a common task, with the defaults already chosen. For a new backend service I'd want the day-one bundle to be: a repo from a template, a CI pipeline that builds, tests and scans, a Dockerfile and deployment manifests, observability wired up with a default dashboard and alerts, ownership metadata registered in the catalog, and a runbook skeleton. The developer should write business logic in the first hour, not wire up infrastructure.\n\nThe key word is supported. The platform team commits to keeping that path working, upgrading it, and fixing vulnerabilities in it centrally. That is the value exchange: you follow our conventions and we take over the undifferentiated work.\n\nTo avoid a straitjacket I'd offer escape hatches. A team can deviate, for example a different language or a custom database, but then they own what we no longer support, and the mandatory guardrails such as ownership and scanning still apply. I'd track deviations too, because a popular escape hatch is a signal the golden path should grow.\n\nMy metric is the share of new services created on the path and the time to first deploy.",
          keyPoints: [
            'Lists concrete day-one contents: CI/CD, observability, scanning, ownership, runbook',
            'Explains the supported-path value exchange',
            'Provides escape hatches with explicit ownership transfer',
            'Keeps non-negotiable guardrails even off the path',
            'Treats frequent deviations as product feedback',
          ],
        },
        {
          id: 'plat-golden-2',
          kind: 'mcq',
          bridge: 'Good. Let me push on how you keep the path from rotting after a service is created.',
          interviewer:
            'A template generated 200 services last year, and now you need to roll a security fix into all their pipelines. Which design makes that easiest?',
          options: [
            {
              text: 'Copy the full pipeline YAML into each generated repo.',
              why: 'Copy-paste scaffolding drifts immediately. Fixing 200 repos means 200 pull requests and some will never merge.',
            },
            {
              text: 'Have generated repos call a versioned shared (reusable) workflow, so the logic lives in one place.',
              why: 'The generated repo stays thin and references a versioned shared pipeline. You fix it once, release a new version, and roll it out via a tag or automated bump.',
            },
            {
              text: 'Ask each team to update their pipeline when a fix is announced.',
              why: 'Relying on announcements is slow and unreliable, and it pushes platform maintenance onto product teams.',
            },
            {
              text: 'Delete the template so no one generates a vulnerable pipeline again.',
              why: 'This does nothing for the 200 existing services and removes the benefit of the path.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-golden-3',
          kind: 'code-fill',
          bridge: 'Exactly. Show me what the thin generated pipeline looks like.',
          interviewer: 'Fill in the blanks so the job calls a shared workflow and passes the caller repository secrets through.',
          lang: 'yaml',
          template:
            "name: ci\non:\n  push:\n    branches: [main]\n  pull_request:\njobs:\n  build:\n    ___: acme/platform-workflows/.github/workflows/service-ci.yml@v1\n    with:\n      language: python\n    secrets: ___",
          blanks: [['uses'], ['inherit']],
          explanation:
            'A job that sets uses to a reusable workflow reference calls it, pinned by tag (@v1) so the platform can release changes deliberately. secrets: inherit passes the caller secrets to the called workflow. Within an organization this is convenient, though a stricter setup passes only the named secrets that are needed.',
        },
        {
          id: 'plat-golden-4',
          kind: 'open',
          bridge: 'Nice. Last one: versioning the path itself.',
          interviewer:
            'You want to ship a breaking change to the golden path, say moving from one ingress setup to another. How do you roll it out across teams you do not manage?',
          modelAnswer:
            "I treat the golden path like a public API with versions and a deprecation policy. The breaking change ships as a new major version of the shared workflow or template, and the old one keeps working for a stated window, say a quarter.\n\nFor adoption I lean on automation more than announcements. A bot, Renovate or Dependabot style, or a scripted pull request, opens the upgrade PR in each repo with a changelog and a link to the migration guide, so the team only has to review and merge. For the long tail I track who is still on the old version in the catalog and nudge owners directly.\n\nI would also canary: move a few friendly teams first, fix the rough edges, then go broad. And I'd keep a compatibility shim where possible so the change is opt-in at first and default later.\n\nWhat I measure is the percentage of services on the latest version over time and the number of support requests the migration generates. When the old version hits its end date I remove it, because indefinitely supporting every old version is how a platform team drowns.",
          keyPoints: [
            'Versions the path and publishes a deprecation window',
            'Automates upgrade pull requests instead of relying on announcements',
            'Canaries with friendly teams first',
            'Tracks version adoption through the catalog',
            'Actually removes the old version at end of life',
          ],
        },
      ],
      takeaway:
        'A golden path is a supported default, not a mandate. Keep generated repos thin by calling versioned shared pipelines, and move teams with automated upgrade PRs.',
    },

    // ───────────────────────── 3. Backstage scaffolder ─────────────────────────
    {
      id: 'plat-scaffolder',
      title: 'Backstage scaffolder templates',
      level: 'core',
      setup:
        'The interviewer asks you to walk through building a "new FastAPI service" template in Backstage.',
      steps: [
        {
          id: 'plat-scaffolder-1',
          kind: 'open',
          interviewer:
            'Walk me through how a Backstage scaffolder template turns a form into a running service. What are the moving parts and what would you put in the skeleton?',
          modelAnswer:
            "A scaffolder template is a catalog entity of kind Template. It has three main sections: parameters, which define the form the developer fills in; steps, which are a list of actions the scaffolder runs; and output, which shows links when it's done.\n\nA typical flow is: a `fetch:template` action renders a skeleton directory using the form values; `publish:github` creates the repo and pushes the rendered files; and `catalog:register` registers the new component so it shows up in the catalog immediately. Steps reference earlier outputs through templating expressions.\n\nIn the skeleton I'd put the app code with a health endpoint, a Dockerfile, the CI workflow calling the shared pipeline, Kubernetes manifests or a Helm values file, OpenTelemetry setup, a default dashboard and alert rules, a `catalog-info.yaml` with owner and system, and a runbook stub.\n\nI'd keep the form short, with name, owner and tier, and use validation. The trade-off is that a template only helps at creation time. Existing repos don't get updates, so shared logic belongs in versioned reusable workflows and base images, not copied files.\n\nSuccess metric: time from clicking create to a deployed service.",
          keyPoints: [
            'Names parameters, steps, and output sections',
            'Describes fetch:template, publish, and catalog:register flow',
            'Lists skeleton contents including observability, ownership and runbook',
            'Notes templates only help at creation time, so shared logic should be referenced',
            'Measures time to first deploy',
          ],
          code: {
            lang: 'yaml',
            caption: 'Skeleton of a scaffolder template. Backstage templating uses a dollar-brace-brace syntax.',
            source:
              "apiVersion: scaffolder.backstage.io/v1beta3\nkind: Template\nmetadata:\n  name: fastapi-service\n  title: FastAPI service\nspec:\n  owner: group:default/platform-team\n  type: service\n  parameters:\n    - title: Basics\n      required: [name, owner]\n      properties:\n        name:\n          type: string\n          pattern: '^[a-z][a-z0-9-]{2,30}$'\n        owner:\n          type: string\n          ui:field: OwnerPicker\n  steps:\n    - id: fetch\n      name: Fetch skeleton\n      action: fetch:template\n      input:\n        url: ./skeleton\n        values:\n          name: ${{ parameters.name }}\n          owner: ${{ parameters.owner }}\n  output:\n    text:\n      - title: Next step\n        content: Your repo is being created.",
          },
        },
        {
          id: 'plat-scaffolder-2',
          kind: 'code-fill',
          bridge: 'Good. Let me check you know the action names.',
          interviewer: 'Fill in the two steps that render the skeleton and then register the result in the catalog.',
          lang: 'yaml',
          template:
            "steps:\n  - id: fetch\n    name: Fetch skeleton\n    action: ___\n    input:\n      url: ./skeleton\n  - id: register\n    name: Register\n    action: ___\n    input:\n      repoContentsUrl: ${{ steps['publish'].output.repoContentsUrl }}\n      catalogInfoPath: /catalog-info.yaml",
          blanks: [['fetch:template'], ['catalog:register']],
          explanation:
            'fetch:template renders a templated directory into the scaffolder workspace, and catalog:register registers the generated catalog-info.yaml as an entity. Action names are provided by scaffolder modules, and recent versions of Backstage may move some into separate plugins, so confirm against your installed action list.',
        },
        {
          id: 'plat-scaffolder-3',
          kind: 'code-bug',
          bridge: 'Right. A colleague sends you this template and says the last step fails. Find the line.',
          interviewer: 'The scaffolder run fails at the register step with an unresolved reference. Which line is wrong?',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: scaffolder.backstage.io/v1beta3\nkind: Template\nmetadata:\n  name: fastapi-service\n  title: FastAPI service\nspec:\n  owner: group:default/platform-team\n  type: service\n  parameters:\n    - title: Basics\n      required: [name]\n      properties:\n        name:\n          type: string\n  steps:\n    - id: fetch\n      name: Fetch skeleton\n      action: fetch:template\n      input:\n        url: ./skeleton\n        values:\n          name: ${{ parameters.name }}\n    - id: publish\n      name: Publish\n      action: publish:github\n      input:\n        repoUrl: github.com?owner=acme&repo=${{ parameters.name }}\n    - id: register\n      name: Register\n      action: catalog:register\n      input:\n        repoContentsUrl: ${{ steps['publish-repo'].output.repoContentsUrl }}\n        catalogInfoPath: /catalog-info.yaml",
          },
          bugLines: [32],
          explanation:
            "The expression references steps['publish-repo'], but the step is declared with id: publish. Step outputs are looked up by the step id, so the reference resolves to nothing. Use steps['publish'].output.repoContentsUrl.",
          fixedSource:
            "        repoContentsUrl: ${{ steps['publish'].output.repoContentsUrl }}",
        },
        {
          id: 'plat-scaffolder-4',
          kind: 'open',
          bridge: 'Found it. Now the governance angle, because a template can create repos in your GitHub org.',
          interviewer:
            'Developers can now create repositories and pipelines with one click. What guardrails and permissions would you put around the scaffolder?',
          modelAnswer:
            "First, least privilege on the credential the scaffolder uses. I would use a GitHub App rather than a personal token, scoped to create repos in the org with only the permissions it needs, and keep the secret in a secret store, not in config files committed to git.\n\nSecond, the template itself is the guardrail. Naming validation in the parameters, a restricted list of owners and system values, and defaults that enforce branch protection, required reviews, and scanning mean that every generated repo is compliant by construction. Backstage also has a permission framework in recent versions, so I can limit who can run or see sensitive templates, for example only the data team sees the database template.\n\nThird, auditability. Scaffolder runs are recorded, and I'd make sure every generated repo is registered with an owner so I can answer who owns this later.\n\nFinally, template review. Templates are code in a repo with CODEOWNERS, because a bad template is a supply-chain risk multiplied across every service it creates. I'd also pin action and image versions inside the skeleton.\n\nI'd track template failure rate as well, since errors are a developer-experience problem.",
          keyPoints: [
            'Uses a scoped GitHub App credential kept in a secret store',
            'Embeds guardrails (validation, branch protection, scanning) in the template',
            'Mentions the Backstage permission framework hedged to recent versions',
            'Ensures ownership registration and audit trail',
            'Reviews templates like code because they multiply across services',
          ],
        },
      ],
      takeaway:
        'A template is parameters, steps and output. Keep forms short, pin step ids correctly, bake guardrails into the skeleton, and review templates like production code.',
    },

    // ───────────────────────── 4. Software catalog ─────────────────────────
    {
      id: 'plat-catalog',
      title: 'Software catalog and ownership metadata',
      level: 'core',
      setup:
        'During an incident drill, nobody could say who owns a failing service. The interviewer asks how a catalog fixes that.',
      steps: [
        {
          id: 'plat-catalog-1',
          kind: 'open',
          interviewer:
            'What is the point of a software catalog, and how do you keep it accurate rather than letting it rot into a stale wiki?',
          modelAnswer:
            "The catalog is the system of record for what exists and who owns it: services, APIs, resources, teams, and how they relate. Its value shows up in moments like incidents, where you need owner, on-call, runbook, dashboards and dependencies in one place, and in automation, where a bot needs to know which team to notify about a vulnerability.\n\nStaleness is the main failure mode, so I design against it. The data lives in the repo as a `catalog-info.yaml` next to the code, so it changes through the same pull request as the service. The scaffolder creates it at birth, so coverage starts at 100 percent for new services. Ingestion is automatic, with discovery scanning the org for those files.\n\nI'd add validation in CI so a malformed or ownerless entity fails the build, and a checker that flags entities whose owner group no longer exists, which happens after reorgs. Where possible I generate data from real sources of truth, such as team membership from the identity provider, instead of hand-typing it.\n\nI would measure catalog coverage, the share of services with a valid owner, and how many incidents had a catalog lookup in the first five minutes.",
          keyPoints: [
            'Describes the catalog as system of record for ownership and relationships',
            'Keeps metadata in the repo and changes it through pull requests',
            'Creates entries via the scaffolder and discovers existing ones automatically',
            'Validates in CI and detects orphaned owners',
            'Derives data from real sources such as the identity provider',
          ],
        },
        {
          id: 'plat-catalog-2',
          kind: 'code-bug',
          bridge: 'Okay. This is a catalog file a team committed, yet the GitHub plugin shows nothing for the repo. Find the problem.',
          interviewer: 'Which line stops the GitHub integration from locating this repository?',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: payments-api\n  description: Handles card payments\n  annotations:\n    github.com/project-slug: payments-api\nspec:\n  type: service\n  lifecycle: production\n  owner: group:default/payments-team\n  system: payments",
          },
          bugLines: [7],
          explanation:
            'The github.com/project-slug annotation must be in org/repo form, such as acme/payments-api. With only the repo name, the plugin cannot resolve which repository to query.',
          fixedSource: '    github.com/project-slug: acme/payments-api',
        },
        {
          id: 'plat-catalog-3',
          kind: 'oneword',
          bridge: 'Yes, annotations are how plugins find their data. A quick one on docs.',
          interviewer:
            'In Backstage, which feature renders markdown documentation that lives in the same repo as the code, inside the portal?',
          accepted: ['techdocs', 'tech docs'],
          explanation:
            'TechDocs builds docs from markdown in the repo (using MkDocs) and serves them in the portal, so documentation changes ship through the same pull request as the code and stays next to the owner metadata.',
        },
        {
          id: 'plat-catalog-4',
          kind: 'mcq',
          bridge: 'Good. Finally, a design call on the catalog data model.',
          interviewer:
            'A team owns three microservices that together form one product. How should you model that in the catalog so incident responders can see the whole picture?',
          options: [
            {
              text: 'Three Components, each with the same System, and the System owned by the team.',
              why: 'A System groups related components and resources, giving a single view of the product while each component keeps its own owner, lifecycle and docs.',
            },
            {
              text: 'One Component representing all three services.',
              why: 'Collapsing them hides separate lifecycles, APIs and dependencies, and makes ownership per deployable unclear.',
            },
            {
              text: 'Three unrelated Components with the team name in the description.',
              why: 'A free-text description cannot be queried or used for navigation or automation, so relationships are lost.',
            },
            {
              text: 'A wiki page listing the three repositories.',
              why: 'A wiki is exactly the stale source of truth the catalog is meant to replace, and tooling cannot consume it.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'The catalog is only as good as its freshness. Keep entity files in the repo, create them at scaffold time, validate in CI, and model products as Systems of Components.',
    },

    // ───────────────────────── 5. Build vs buy ─────────────────────────
    {
      id: 'plat-buildbuy',
      title: 'Backstage vs Port vs Cortex',
      level: 'core',
      setup:
        'A 150-engineer company has no portal. The CTO asks whether to stand up Backstage or buy a commercial portal.',
      steps: [
        {
          id: 'plat-buildbuy-1',
          kind: 'open',
          interviewer:
            'Do we run Backstage ourselves, or buy something like Port or Cortex? Give me a recommendation and the trade-offs.',
          modelAnswer:
            "It depends mostly on how many engineers I can dedicate to it, so I'd ask that first. Backstage is an open-source framework, not a product you install. You build and operate a TypeScript app, manage plugins, upgrade it as it evolves, and write custom plugins for anything specific. In return you get maximum flexibility, no per-seat licence, and a large plugin ecosystem. Teams commonly underestimate the ongoing maintenance, and a rule of thumb I've seen is that it needs a small dedicated team to be healthy.\n\nCommercial portals such as Port or Cortex are hosted products. They typically get you to a useful catalog, scorecards and self-service actions much faster, with less code to own, at the cost of subscription fees and the limits of their data model and extension points. Their features change quickly, so I'd check current capabilities rather than assume.\n\nFor 150 engineers with a platform team of two or three, I would lean towards buying or at least running a time-boxed proof of concept on both, because the portal is not the differentiator. I'd pick Backstage if we have strong frontend capacity, need deep customisation, or have data-control constraints.\n\nWhatever we pick, I'd keep metadata in git so switching later is cheap.",
          keyPoints: [
            'Frames Backstage as a framework with ongoing maintenance cost',
            'Names commercial portal strengths: speed, less code, subscription cost',
            'Bases the recommendation on team capacity and customisation needs',
            'Suggests a time-boxed proof of concept',
            'Keeps metadata portable in git to reduce lock-in',
          ],
        },
        {
          id: 'plat-buildbuy-2',
          kind: 'mcq',
          bridge: 'Reasonable. Now something that bites teams whichever path they pick.',
          interviewer:
            'Six months after launch, the portal is live but engineers rarely open it. Which action is most likely to fix that?',
          options: [
            {
              text: 'Add more plugins so the portal has more features.',
              why: 'More features in a portal nobody visits does not change the habit. Integration with real tasks does.',
            },
            {
              text: 'Make the portal the place where the highest-frequency tasks start, such as creating a service, finding an owner, or checking a deploy.',
              why: 'Adoption follows real jobs to be done. Anchoring the portal in daily workflows creates the habit, and you can measure it with repeat usage.',
            },
            {
              text: 'Redesign the colour scheme and branding.',
              why: 'Visual polish helps trust but does not change whether the portal saves time.',
            },
            {
              text: 'Send a company-wide email announcing it again.',
              why: 'Awareness is rarely the blocker. Developers need a reason that pays off in their daily work.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-buildbuy-3',
          kind: 'open',
          bridge: 'Agreed. Last, how would you hedge the decision?',
          interviewer:
            'How do you structure the portal rollout so that a wrong build-or-buy call is cheap to reverse?',
          modelAnswer:
            "I'd separate the data from the UI. The authoritative metadata, ownership, lifecycle and dependencies, stays in `catalog-info.yaml` style files in each repo, and the infrastructure definitions stay in Terraform or Crossplane. Then the portal is a view and a set of actions on top. If I switch from Backstage to a commercial tool, or the reverse, I'm re-ingesting files, not re-keying data.\n\nSecond, I'd make the self-service actions thin wrappers. A template or action should call a script, a workflow, or an API that I own, so the logic isn't trapped in one vendor's action format.\n\nThird, I'd run a proof of concept with a real use case, for example creating a service and finding its owner, and score it with real developers using fixed criteria: time to first deploy, number of clicks, and subjective ease. That replaces opinion with evidence.\n\nFourth, I'd set a review date, say after two quarters, with agreed success metrics, so the decision gets revisited deliberately and not by drift.\n\nThe portal is a front door. The value is in what is behind it, so I'd invest there first.",
          keyPoints: [
            'Keeps metadata in git and infrastructure definitions outside the portal',
            'Makes portal actions thin wrappers around owned automation',
            'Runs a scored proof of concept with real developers',
            'Schedules a review against agreed metrics',
          ],
        },
      ],
      takeaway:
        'Choose by team capacity, not features. Keep metadata and automation portable so the portal is a swappable front door.',
    },

    // ───────────────────────── 6. Crossplane ─────────────────────────
    {
      id: 'plat-crossplane',
      title: 'Self-service infrastructure with Crossplane',
      level: 'deep',
      setup:
        'Product teams keep filing tickets for databases. The interviewer wants a self-service API in Kubernetes terms.',
      steps: [
        {
          id: 'plat-crossplane-1',
          kind: 'open',
          interviewer:
            'Explain how Crossplane lets a developer request a Postgres database with a few lines of YAML without knowing anything about the cloud provider. What would you expose and what would you hide?',
          modelAnswer:
            "Crossplane extends Kubernetes with an API for infrastructure. As the platform engineer I define a custom API with a CompositeResourceDefinition, an XRD, which says what developers can ask for. For a database I might expose just `size`, `storageGB` and `environment`. Then a Composition says how to satisfy that request, mapping it to concrete managed resources from a provider: a subnet group, an instance, a parameter group, a security group, tagged with the owner.\n\nA developer submits a small claim in their namespace, say `kind: PostgreSQLInstance` with `size: small`, and Crossplane reconciles it continuously, writing the connection details to a secret. Because it's a controller, drift gets corrected, which is a difference from running Terraform on demand.\n\nWhat I hide is everything with a security or cost impact: VPC IDs, encryption settings, backup policy, instance classes. Those are encoded in the Composition, so the safe option is the only option. What I expose is a small number of well-named choices.\n\nThe trade-off is operational weight. You're running controllers, providers and compositions, versioning the API, and debugging through layers. Details like claims versus namespaced composite resources, and how compositions are authored, have changed across recent versions, so I'd check the docs for the version we run.",
          keyPoints: [
            'Distinguishes XRD (the API) from Composition (the implementation)',
            'Describes a developer-facing claim with few parameters',
            'Explains continuous reconciliation and connection secrets',
            'Hides security and cost settings inside the Composition',
            'Acknowledges operational weight and version differences',
          ],
          code: {
            lang: 'yaml',
            caption: 'What the developer writes. The kind and fields come from your platform API.',
            source:
              "apiVersion: platform.example.org/v1alpha1\nkind: PostgreSQLInstance\nmetadata:\n  name: orders-db\n  namespace: orders\nspec:\n  parameters:\n    size: small\n    storageGB: 20\n  writeConnectionSecretToRef:\n    name: orders-db-conn",
          },
        },
        {
          id: 'plat-crossplane-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see the platform side of that API.',
          interviewer: 'Fill in the XRD field that makes the namespaced claim kind available to developers.',
          lang: 'yaml',
          template:
            "apiVersion: apiextensions.crossplane.io/v1\nkind: CompositeResourceDefinition\nmetadata:\n  name: xpostgresqlinstances.platform.example.org\nspec:\n  group: platform.example.org\n  names:\n    kind: XPostgreSQLInstance\n    plural: xpostgresqlinstances\n  ___:\n    kind: PostgreSQLInstance\n    plural: postgresqlinstances\n  versions:\n    - name: v1alpha1\n      served: true\n      referenceable: true\n      schema:\n        openAPIV3Schema:\n          type: object",
          blanks: [['claimNames']],
          explanation:
            'claimNames defines the namespaced kind that developers create, while names defines the cluster-scoped composite resource it is bound to. In recent Crossplane releases the model has been evolving toward namespaced composite resources without claims, so check the docs for your version.',
        },
        {
          id: 'plat-crossplane-3',
          kind: 'mcq',
          bridge: 'Right. Now a design trade-off versus the Terraform approach you already use.',
          interviewer:
            'Someone deletes the claim for a production database. What should you have configured beforehand to avoid destroying data?',
          options: [
            {
              text: 'Nothing, because Crossplane never deletes managed resources.',
              why: 'By default deleting the claim deletes the composed resources, and the default deletion policy is to delete them in the external system.',
            },
            {
              text: 'Set the managed resources to a deletion policy of Orphan, enable the cloud-side deletion protection and final snapshots, and restrict who can delete claims via RBAC.',
              why: 'Layers of protection: orphan keeps the cloud resource, provider-level deletion protection and snapshots survive mistakes, and RBAC limits blast radius.',
            },
            {
              text: 'Back up the Kubernetes etcd regularly.',
              why: 'Backing up etcd restores the YAML objects, not the data inside the external database.',
            },
            {
              text: 'Rely on reconciliation to recreate the database.',
              why: 'Reconciliation would recreate an empty database, not restore your data.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-crossplane-4',
          kind: 'open',
          bridge: 'Good, defence in depth. Now the choice itself.',
          interviewer:
            'We already have a Terraform module library. Why would you introduce Crossplane at all, and when would you not?',
          modelAnswer:
            "I'd introduce Crossplane when the main need is a Kubernetes-native self-service API with continuous reconciliation, for example developers already live in kubectl and GitOps, and I want infrastructure requests to flow through the same Argo CD or Flux pipeline as their app. The XRD gives me a proper typed API, RBAC per namespace, and drift correction for free.\n\nI would not introduce it when Terraform already works and the pain is elsewhere. Terraform has a bigger module ecosystem, more engineers who know it, mature plan and review workflows, and tooling like Atlantis, Spacelift or HCP Terraform. Adding a second infrastructure control plane has a real cost in skills, debugging, and provider coverage gaps.\n\nA pragmatic middle path is to keep Terraform modules as the implementation, and put a self-service layer in front, such as a portal template that opens a pull request with a small module call. Developers get one-click requests, and the platform team keeps plan review and state in one place.\n\nMy recommendation for a team with a working Terraform library is to start with that template-plus-PR approach, measure ticket volume and lead time, and adopt Crossplane only if we hit the limits of it, like needing continuous reconciliation.",
          keyPoints: [
            'Credits Crossplane for typed API, RBAC and continuous reconciliation',
            'Weighs against Terraform ecosystem, skills and review tooling',
            'Costs of a second control plane stated',
            'Offers template-opens-PR as a pragmatic middle path',
            'Ties the decision to measured pain',
          ],
        },
      ],
      takeaway:
        'Crossplane gives you a typed, reconciled self-service API at the price of another control plane. Encode safety in the Composition and protect stateful resources against deletion.',
    },

    // ───────────────────────── 7. Terraform self-service ─────────────────────────
    {
      id: 'plat-tfself',
      title: 'Terraform self-service and automation platforms',
      level: 'core',
      setup:
        'Your Terraform runs from laptops today. The interviewer asks how you would make it safe and self-service.',
      steps: [
        {
          id: 'plat-tfself-1',
          kind: 'open',
          interviewer:
            'How would you let product teams provision infrastructure from vetted Terraform modules without letting them run terraform apply from their laptops?',
          modelAnswer:
            "I'd put three things in place. First, a curated module library with versioned releases: opinionated modules for a service database, a queue, a bucket, with safe defaults for encryption, tags and backups, and a few inputs. Teams call a module at a pinned version, they don't write raw resources.\n\nSecond, a pull-request workflow through an automation platform: Atlantis, Spacelift, or HCP Terraform. A change opens a PR, the platform runs the plan and posts it as a comment, policy checks run with OPA or Sentinel or Checkov, a reviewer approves, and apply runs from the platform after approval or merge. Credentials live in the platform, so developers never hold cloud admin keys, and I get an audit trail and state locking.\n\nThird, an entry point that lowers the barrier. A portal template that generates the PR with a module call and the right directory layout, so a developer fills in a form and gets a PR.\n\nTrade-offs: Atlantis is self-hosted and simple but you operate it, while Spacelift and HCP Terraform are managed with richer policy and drift detection at a cost. I'd measure lead time from request to provisioned resource, plan failure rate, and the number of manual escapes.",
          keyPoints: [
            'Curated, versioned modules with safe defaults and few inputs',
            'Plan-on-PR and apply-after-approval through an automation platform',
            'Credentials held by the platform, with audit trail and state locking',
            'Policy checks in the pipeline',
            'Template that generates the PR for the developer',
            'Compares self-hosted and managed options',
          ],
          code: {
            lang: 'hcl',
            caption: 'What a team commits: a small module call at a pinned version.',
            source:
              'module "orders_db" {\n  source  = "git::https://github.com/acme/terraform-modules.git//postgres?ref=v2.3.0"\n\n  name        = "orders"\n  size        = "small"\n  owner_team  = "orders"\n  environment = "prod"\n}',
          },
        },
        {
          id: 'plat-tfself-2',
          kind: 'code-bug',
          bridge: 'Good. This Atlantis config was written for that layout, and people say module changes are not planned. What is wrong?',
          interviewer: 'Find the line that causes changes to the shared module to be missed by autoplan.',
          code: {
            lang: 'yaml',
            source:
              "version: 3\nprojects:\n  - name: orders-prod\n    dir: envs/prod/orders\n    workflow: default\n    autoplan:\n      enabled: true\n      when_modified: [\"*.tf\"]\n    apply_requirements: [approved, mergeable]",
          },
          bugLines: [8],
          explanation:
            'when_modified patterns are relative to the project dir, so only files directly inside envs/prod/orders trigger autoplan. A change in a shared module directory elsewhere in the repo never matches. Add a pattern such as ../../../modules/**/*.tf so module edits plan every project that uses them.',
          fixedSource:
            '      when_modified: ["*.tf", "../../../modules/**/*.tf"]',
        },
        {
          id: 'plat-tfself-3',
          kind: 'mcq',
          bridge: 'Yes, subtle and common. Now why centralise runs at all?',
          interviewer:
            'What is the strongest reason to run Terraform from a shared automation platform rather than from each developer machine?',
          options: [
            {
              text: 'Terraform only works in a CI environment.',
              why: 'Terraform runs anywhere. The reason for a platform is control, not a technical limitation.',
            },
            {
              text: 'Runs are faster on the server.',
              why: 'Speed may vary, but it is not the main benefit. Plan and apply time is dominated by provider API calls.',
            },
            {
              text: 'Credentials, state locking, policy checks, and an audit trail are centralised, so no developer needs standing cloud admin access.',
              why: 'Centralising runs puts permissions in one place and ties every change to a reviewed PR and a recorded apply.',
            },
            {
              text: 'It removes the need for code review.',
              why: 'The opposite is true. The platform enforces review through plan-in-PR and approval gates.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'plat-tfself-4',
          kind: 'open',
          bridge: 'Agreed. Now consider the lifecycle of the modules themselves.',
          interviewer:
            'You need to release a breaking change to the Postgres module that affects 60 live databases. How do you do it without causing an outage?',
          modelAnswer:
            "I'd start by making the breaking nature visible: a new major version, a changelog, and a migration note. Teams are pinned to the old version, so nothing changes under them until they choose to upgrade, and I can see who is on which version from the repo scan or the catalog.\n\nBefore release I'd test the upgrade against a copy of a real state, because the dangerous cases are changes that force replacement of a stateful resource. I'd read the plan carefully for destroy-and-create on the database instance. Where a rename or restructure is unavoidable I would ship `moved` blocks so Terraform updates state instead of recreating, and add `lifecycle { prevent_destroy = true }` on the stateful resources as a backstop.\n\nFor rollout I'd upgrade a few non-critical databases first, then production in batches, using automated upgrade PRs and requiring a human review of each plan. I'd schedule around change windows, and make sure backups and point-in-time recovery are verified beforehand.\n\nI'd measure plans showing unexpected destroys, which should be zero, and the percentage of databases on the current major version, and I'd set an end-of-support date for the old one.",
          keyPoints: [
            'New major version with pinned consumers and a changelog',
            'Tests upgrade against realistic state and inspects plans for forced replacement',
            'Uses moved blocks and prevent_destroy for stateful resources',
            'Batches rollout starting with low-risk databases and verifies backups',
            'Tracks version adoption and sets an end-of-support date',
          ],
        },
      ],
      takeaway:
        'Self-service Terraform means versioned modules, plan-on-PR with centralised credentials and policy, and careful treatment of breaking module changes on stateful resources.',
    },

    // ───────────────────────── 8. Preview environments ─────────────────────────
    {
      id: 'plat-preview',
      title: 'Ephemeral preview environments per pull request',
      level: 'core',
      setup:
        'Reviewers want to click through a change before merging. The interviewer asks how you would build a preview environment for every pull request.',
      steps: [
        {
          id: 'plat-preview-1',
          kind: 'open',
          interviewer:
            'Design preview environments that spin up per pull request and disappear after merge. What are the hard parts?',
          modelAnswer:
            "The basic loop is simple. On pull request open or push, CI builds an image tagged with the commit SHA, deploys it into an isolated namespace named after the PR, and posts the URL as a comment. On close or merge, a teardown job deletes the namespace. In Kubernetes I'd use a wildcard DNS record and an ingress rule such as `pr-123.preview.example.com`, with a wildcard certificate so I'm not requesting one per PR.\n\nThe hard parts are the dependencies and the cleanup. A preview of one service needs a database and maybe other services. I'd use lightweight seeded databases, shared dev instances with a schema per PR, or mocks, and never point previews at production data. Secrets need care too: previews get a restricted set of credentials, and PRs from forks must not receive secrets at all.\n\nCleanup is where these systems leak money. I'd make teardown a separate workflow triggered on close, and add a TTL reaper that deletes anything older than a few days or with no recent commits, since a missed webhook otherwise leaves it running forever.\n\nI'd cap resources with a per-namespace quota and measure preview creation time, cost per preview, and the number of orphaned environments, which should trend to zero.",
          keyPoints: [
            'Builds per-commit image and deploys to a per-PR namespace with a predictable URL',
            'Uses wildcard DNS and certificates',
            'Handles dependencies with seeded or isolated data, never production data',
            'Restricts secrets, particularly for fork PRs',
            'Guarantees cleanup with teardown on close plus a TTL reaper',
            'Applies quotas and measures cost and orphan count',
          ],
        },
        {
          id: 'plat-preview-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the workflow a teammate wrote, and previews are piling up after merge. Why?',
          interviewer: 'Find the line that prevents the teardown job from ever running.',
          code: {
            lang: 'yaml',
            source:
              "name: preview\non:\n  pull_request:\n    types: [opened, synchronize]\nenv:\n  PR: ${{ github.event.number }}\njobs:\n  deploy:\n    if: github.event.action != 'closed'\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: helm upgrade --install app-$PR ./chart --namespace pr-$PR --create-namespace\n  teardown:\n    if: github.event.action == 'closed'\n    runs-on: ubuntu-latest\n    steps:\n      - run: kubectl delete namespace pr-$PR --ignore-not-found",
          },
          bugLines: [4],
          explanation:
            'The trigger only lists opened and synchronize, so the workflow never fires when the PR is closed and the if on the teardown job can never be true. Add closed to the types list. Reopened is also worth including so a reopened PR gets its environment back.',
          fixedSource: '    types: [opened, synchronize, reopened, closed]',
        },
        {
          id: 'plat-preview-3',
          kind: 'code-fill',
          bridge: 'Exactly. Now make the environments safe to leave running for a few days.',
          interviewer: 'Fill in the quota fields that cap total CPU requests and the number of pods in each preview namespace.',
          lang: 'yaml',
          template:
            "apiVersion: v1\nkind: ResourceQuota\nmetadata:\n  name: preview-quota\n  namespace: pr-123\nspec:\n  hard:\n    ___: \"2\"\n    ___: \"10\"",
          blanks: [['requests.cpu'], ['pods']],
          explanation:
            'ResourceQuota hard limits use keys like requests.cpu for total CPU requested across the namespace and pods for the object count. With a compute quota in place, pods must declare requests, so pair it with a LimitRange that supplies defaults.',
        },
        {
          id: 'plat-preview-4',
          kind: 'open',
          bridge: 'Good. Finally, the security angle, since previews run unreviewed code.',
          interviewer:
            'Previews execute code from pull requests. What security risks does that create and how do you mitigate them?',
          modelAnswer:
            "The core risk is that a pull request is untrusted input that now runs on our infrastructure with our credentials nearby. The classic mistake is using a trigger that runs with repository secrets while checking out code from a fork, for example `pull_request_target` combined with checking out the PR head. That lets a malicious PR exfiltrate secrets. I would avoid that combination, and for fork PRs either skip previews or require a maintainer to apply a label that triggers the deploy after reviewing the diff.\n\nSecond, isolation. Each preview lives in its own namespace with a default-deny network policy, a quota, and a restricted service account with no cluster permissions. Previews must not reach production databases or internal admin services, so they run in a separate cluster or node pool where possible.\n\nThird, credentials. I use short-lived OIDC-issued tokens for the deploy job scoped to the preview environment, and preview apps only get dummy or low-privilege secrets.\n\nFourth, exposure. Preview URLs are public by default on many setups, so I'd put them behind SSO or an allow-list, since they may leak unreleased features.\n\nI'd measure with periodic audits of what credentials previews hold and what they can reach.",
          keyPoints: [
            'Identifies untrusted PR code plus secrets as the core risk',
            'Warns about pull_request_target with checkout of PR head',
            'Isolates namespaces with network policy, quota and minimal service account',
            'Uses short-lived scoped credentials and dummy secrets',
            'Protects preview URLs behind SSO or allow-list',
          ],
        },
      ],
      takeaway:
        'Previews are cheap to start and expensive to forget. Trigger teardown on close, add a TTL reaper, cap resources, and never mix untrusted PR code with secrets.',
    },

    // ───────────────────────── 9. Multi-tenancy ─────────────────────────
    {
      id: 'plat-tenancy',
      title: 'Multi-tenancy, quotas and noisy neighbours',
      level: 'deep',
      setup:
        'Forty teams share three Kubernetes clusters. The interviewer wants to know how you keep them from hurting each other and how you bill them fairly.',
      steps: [
        {
          id: 'plat-tenancy-1',
          kind: 'open',
          interviewer:
            'Forty teams share a cluster. Describe how you isolate them, protect against noisy neighbours, and allocate cost.',
          modelAnswer:
            "I'd use a namespace per team or per service as the unit of tenancy, and give each one a standard bundle that the platform creates, not hand-built. That bundle has RBAC bound to the team's group, a ResourceQuota for CPU, memory and object counts, a LimitRange for sensible defaults so pods always have requests, and a default-deny NetworkPolicy with explicit allows.\n\nFor noisy neighbours, quotas stop one team claiming everything, requests and limits drive scheduling and prevent CPU or memory starvation, and PriorityClasses decide who gets evicted first under pressure. Disk, ephemeral storage and API server load are the less obvious ones, so I'd set ephemeral-storage limits and watch API request rates. For stronger isolation, such as untrusted workloads or regulated data, namespaces aren't enough, and I'd use separate node pools with taints, or separate clusters.\n\nFor cost allocation, I enforce labels such as team, service and cost-centre through admission policy, and use a tool like OpenCost or the cloud provider's split cost allocation to attribute spend, including a share of idle capacity. I'd show each team a showback report before ever doing chargeback.\n\nI'd measure quota utilisation versus requests, throttling, evictions, and the share of spend that is unallocated.",
          keyPoints: [
            'Namespace per tenant created with a standard platform-provided bundle',
            'Quota, LimitRange, RBAC and default-deny NetworkPolicy',
            'Noisy-neighbour controls: requests and limits, priority, storage limits',
            'Knows when namespaces are insufficient and uses node pools or clusters',
            'Cost allocation via enforced labels, showback first',
          ],
          code: {
            lang: 'yaml',
            caption: 'Quota plus a LimitRange so every pod has requests.',
            source:
              "apiVersion: v1\nkind: ResourceQuota\nmetadata:\n  name: team-quota\n  namespace: team-a\nspec:\n  hard:\n    requests.cpu: \"20\"\n    requests.memory: 64Gi\n    limits.memory: 96Gi\n    pods: \"100\"\n---\napiVersion: v1\nkind: LimitRange\nmetadata:\n  name: defaults\n  namespace: team-a\nspec:\n  limits:\n    - type: Container\n      defaultRequest:\n        cpu: 100m\n        memory: 128Mi\n      default:\n        memory: 256Mi",
          },
        },
        {
          id: 'plat-tenancy-2',
          kind: 'code-bug',
          bridge: 'Good. This policy was meant to restrict ingress to the same namespace only, yet teams in other namespaces can reach these pods. Find it.',
          interviewer: 'Which line breaks the isolation?',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-same-namespace\n  namespace: team-a\nspec:\n  podSelector: {}\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector: {}",
          },
          bugLines: [11],
          explanation:
            'An empty namespaceSelector matches every namespace in the cluster, so ingress is allowed from everywhere. To allow only pods in the same namespace, use an empty podSelector in the from rule, which selects pods in the policy namespace. Also remember NetworkPolicies are only enforced if the CNI supports them.',
          fixedSource: '        - podSelector: {}',
        },
        {
          id: 'plat-tenancy-3',
          kind: 'mcq',
          bridge: 'Yes. Let me ask about a failure mode with quotas.',
          interviewer:
            'You add a ResourceQuota on requests.cpu to a namespace that already has running deployments. A rollout then fails to create new pods. What is the most likely cause?',
          options: [
            {
              text: 'Quotas only apply to new namespaces, so this is unrelated.',
              why: 'Quotas apply to pod creation in the existing namespace. Running pods are not killed, but new ones are checked.',
            },
            {
              text: 'The new pods do not set CPU requests, or the rollout surge pushes total requests past the quota, so pod creation is rejected.',
              why: 'When a compute quota exists, pods must declare the quota-tracked resources, and surge pods during a rolling update count against the limit too. A LimitRange default and some headroom fix it.',
            },
            {
              text: 'The scheduler is out of nodes.',
              why: 'Out-of-capacity pods are created and sit Pending. A quota violation rejects creation at admission, with a forbidden error.',
            },
            {
              text: 'Quotas break image pulls.',
              why: 'Quotas have no effect on image pulls. Pull failures show up as ImagePullBackOff.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-tenancy-4',
          kind: 'open',
          bridge: 'Good. Now the human side of quotas.',
          interviewer:
            'A team says your quota is blocking an urgent launch and wants it doubled today. How do you handle quota policy so it is a guardrail and not a bottleneck?',
          modelAnswer:
            "I'd make quota changes self-service with review, not a ticket queue. Quotas live in git as part of the tenant definition, so a team opens a PR to raise theirs, a bot shows current utilisation next to the request, and an approver can merge quickly. That gives an audit trail without a human relay.\n\nFor genuine urgency there's a fast path: a pre-approved bump of, say, up to 25 percent that a team lead can approve, and a clear on-call escalation for beyond that. I would rather have a quick yes with a record than a slow no that pushes people to ask for far too much.\n\nI'd also look at why they need more. Often requests are inflated compared with real usage, so I'd show them actual versus requested CPU and memory and recommend right-sizing. If there is true capacity pressure I'd see whether the cluster autoscaler has headroom and whether the cost is understood and budgeted.\n\nTo avoid hoarding I'd review utilisation quarterly and reclaim idle quota.\n\nI'd measure time to approve a quota change, the ratio of requested to used resources per team, and how often launches were blocked by quota. The last one should be near zero.",
          keyPoints: [
            'Quotas as code with PR-based self-service changes',
            'Defines a fast path for urgent bumps with an audit trail',
            'Investigates requested versus actual usage and right-sizes',
            'Checks capacity and budget before approving',
            'Reviews and reclaims idle quota, measures time to approve',
          ],
        },
      ],
      takeaway:
        'Tenancy is a standard bundle: RBAC, quota, defaults and default-deny networking. Make changes self-service, allocate cost via enforced labels, and escalate isolation beyond namespaces when risk demands.',
    },

    // ───────────────────────── 10. Measuring success ─────────────────────────
    {
      id: 'plat-metrics',
      title: 'Measuring platform success',
      level: 'core',
      setup:
        'Leadership wants proof the platform team is worth its headcount. The interviewer asks what you would measure.',
      steps: [
        {
          id: 'plat-metrics-1',
          kind: 'open',
          interviewer:
            'How do you demonstrate that the platform team is improving developer productivity? Which metrics, and which would you avoid?',
          modelAnswer:
            "I'd use a small set of metrics at three levels. For delivery outcomes, the DORA metrics: deployment frequency, lead time for changes, change failure rate, and time to restore service (newer DORA reports call it failed deployment recovery time, so check which version your org follows). They're outcome measures across the whole system, so they show whether engineering is speeding up and staying stable. For platform-specific experience, time to first deploy for a new service or a new hire is my headline, plus adoption rate: the percentage of services on the golden path. For sentiment, a short quarterly developer survey asking about satisfaction and the top frictions, since numbers alone miss why.\n\nI would avoid vanity and individual metrics such as lines of code or story points, and never use DORA numbers to rank teams, because they get gamed and context differs a lot between, say, a mobile app and a payments core.\n\nI'd baseline before launching anything, so I can attribute change, and I'd pair a speed metric with a quality one so we don't trade stability for velocity. I'd also track platform reliability itself, for example CI availability and pipeline duration, because an unreliable platform erodes trust.\n\nI'd report trends, with a couple of developer quotes, not just a dashboard.",
          keyPoints: [
            'Names the four DORA metrics and treats them as team or system outcomes',
            'Uses time to first deploy and adoption rate as platform-specific metrics',
            'Adds a developer satisfaction survey',
            'Avoids vanity metrics and ranking teams',
            'Baselines first and pairs speed with stability',
          ],
        },
        {
          id: 'plat-metrics-2',
          kind: 'mcq',
          bridge: 'Good. Let me test that you can reason about what a metric movement means.',
          interviewer:
            'After the platform launch, deployment frequency doubled, but change failure rate also rose noticeably. What is the best response?',
          options: [
            {
              text: 'Declare success because frequency doubled.',
              why: 'Ignoring the failure rate means optimising speed at the expense of stability, which DORA metrics are designed to expose.',
            },
            {
              text: 'Investigate whether safety nets such as test, canary and rollback support are keeping pace with the faster flow, and fix the gaps.',
              why: 'Faster delivery needs matching progressive delivery and tests. The pairing of speed and stability metrics points you at where the golden path is missing guardrails.',
            },
            {
              text: 'Throttle deployments back to the old rate.',
              why: 'This treats the symptom and removes the benefit. Smaller, safer, more frequent changes are usually the goal.',
            },
            {
              text: 'Stop tracking change failure rate since it is noisy.',
              why: 'Dropping the inconvenient metric hides the signal. Fix its definition if noisy, do not remove it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-metrics-3',
          kind: 'oneword',
          bridge: 'Right. And the headline metric for a platform team.',
          interviewer:
            'Complete the phrase: the headline platform metric is time to first what?',
          accepted: ['deploy', 'deployment', 'production deploy', 'prod deploy'],
          explanation:
            'Time to first deploy, from zero to a service running in production, captures the whole onboarding experience in one number. It is easy to explain, hard to game, and you improve it by removing the friction you find when watching someone else try.',
        },
        {
          id: 'plat-metrics-4',
          kind: 'open',
          bridge: 'Good. Let us make it concrete.',
          interviewer:
            'Show me how you would actually measure time to first deploy for new services, and what you would do with the number.',
          modelAnswer:
            "I'd define it precisely first: the time from the scaffolder run, or the repo creation event, to the first successful deployment to production, with the median and the 90th percentile reported. The p90 matters because a few teams stuck for weeks are the ones with the real problems.\n\nFor data, I'd emit events from systems I already own. The scaffolder gives me the start timestamp and the template version. The CI or deployment system gives me the first successful production deploy for that repo, joined via the catalog entity name. I'd store these in a small table or push them to the metrics backend, and then query it. I'd also record intermediate milestones, such as first CI green and first staging deploy, so I can see where the time goes.\n\nThen I use the number to drive work. I'd watch a developer who's new to the platform go through it, unprompted, and note every point they hesitate. The top blockers become the roadmap, whether that's permissions, a missing approval, or confusing docs.\n\nI'd report it per template version, to see if changes help, and exclude abandoned experiments so the number isn't polluted. The goal is a steadily falling p90.",
          keyPoints: [
            'Defines start and end events precisely and reports median and p90',
            'Collects timestamps from scaffolder, CI and deploy systems joined through the catalog',
            'Records intermediate milestones to locate delay',
            'Combines the number with observed user sessions to find blockers',
            'Segments by template version and excludes abandoned services',
          ],
          code: {
            lang: 'sql',
            caption: 'Median and p90 of hours to first production deploy, by template version.',
            source:
              "SELECT template_version,\n       percentile_cont(0.5) WITHIN GROUP (ORDER BY hours) AS p50_hours,\n       percentile_cont(0.9) WITHIN GROUP (ORDER BY hours) AS p90_hours\nFROM (\n  SELECT s.template_version,\n         EXTRACT(EPOCH FROM (MIN(d.deployed_at) - s.created_at)) / 3600 AS hours\n  FROM scaffolded_services s\n  JOIN deploys d ON d.service = s.service AND d.env = 'prod' AND d.status = 'success'\n  GROUP BY s.service, s.template_version, s.created_at\n) t\nGROUP BY template_version;",
          },
        },
      ],
      takeaway:
        'Measure outcomes and experience: DORA, time to first deploy, adoption and satisfaction. Baseline first, pair speed with stability, and use the numbers to find friction, not to rank people.',
    },

    // ───────────────────────── 11. Saying no ─────────────────────────
    {
      id: 'plat-sayno',
      title: 'Requirements, roadmap and saying no',
      level: 'warmup',
      setup:
        'The interviewer plays a product team lead who has just asked your platform team to support a niche runtime.',
      steps: [
        {
          id: 'plat-sayno-1',
          kind: 'open',
          interviewer:
            "I run a team that writes Elixir services. I need the platform to support Elixir builds, deploys and dashboards by next quarter. You're the platform lead. What do you say?",
          modelAnswer:
            "I would start by understanding the need, not the solution. How many services will be Elixir, how many teams, and what is painful today? If it's one team with two services, a full golden path for Elixir is probably not worth the long-term support burden, because every path we support commits us to patching, upgrading and answering questions forever.\n\nSo I'd offer a tiered answer. The layers that are language-independent, like the container deploy pipeline, ownership in the catalog, logging and tracing via OpenTelemetry and Kubernetes manifests, they can use today through an escape hatch. I'd help them wire it up once and document it. The language-specific parts, a starter template and build cache tuning, they own for now.\n\nI'd be explicit about the criteria that would move Elixir onto the supported path: say three or more teams, or a strategic business reason, at which point we put it on the roadmap and staff it.\n\nSaying no works when it's transparent: I'd write the decision down with the reasoning, share the roadmap showing what we're prioritising instead, and revisit it quarterly. I'd also ask what they'd deprioritise in my place, to turn it into a shared trade-off.",
          keyPoints: [
            'Clarifies the underlying need and scale before committing',
            'Considers the long-term support cost of each supported path',
            'Offers a partial answer: language-independent layers plus an escape hatch',
            'States explicit criteria for promotion onto the supported path',
            'Documents the decision and revisits it',
          ],
        },
        {
          id: 'plat-sayno-2',
          kind: 'mcq',
          bridge: 'That is fair. Let me ask how you gather input in the first place.',
          interviewer:
            'You are planning next quarter. Which input is the most reliable basis for prioritising platform work?',
          options: [
            {
              text: 'The loudest request from the most senior engineer.',
              why: 'Seniority or volume is not a measure of impact. It biases the roadmap towards the best-connected users.',
            },
            {
              text: 'A combination of ticket and support data, funnel metrics like time to first deploy, survey results, and direct interviews, weighted by how many developers each problem affects.',
              why: 'Triangulating quantitative and qualitative signals, weighted by reach and frequency, identifies the highest-leverage problems and avoids anecdote bias.',
            },
            {
              text: 'Whatever technology the platform team finds most interesting.',
              why: 'Resume-driven priorities produce impressive tools nobody asked for, the classic cause of low adoption.',
            },
            {
              text: 'Copy the roadmap of a famous platform from a conference talk.',
              why: 'Other companies have different scale and constraints. Their solutions may not match your actual friction.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'plat-sayno-3',
          kind: 'oneword',
          bridge: 'Good. One more term to close out.',
          interviewer:
            'What do you call the sanctioned way for a team to deviate from the golden path while taking on its own support burden?',
          accepted: ['escape hatch', 'escape-hatch', 'escapehatch'],
          explanation:
            'An escape hatch lets teams with unusual needs step off the paved road without being blocked. The trade is explicit: they own what the platform no longer supports, and the mandatory guardrails still apply.',
        },
      ],
      takeaway:
        'Saying no works when it is transparent: understand the need, offer the language-independent layers, publish promotion criteria, and prioritise by evidence of reach.',
    },

    // ───────────────────────── 12. Cluster upgrades ─────────────────────────
    {
      id: 'plat-upgrades',
      title: 'Upgrading a fleet of Kubernetes clusters without an outage',
      level: 'core',
      setup:
        "The platform runs a dozen clusters, and the Kubernetes version two clusters are on is about to leave support.",
      steps: [
        {
          id: 'plat-upgrades-1',
          kind: 'open',
          interviewer:
            "Kubernetes ships a minor release every few months and we are two minors behind on a dozen clusters. How do you make upgrades routine, and how do you do one safely?",
          modelAnswer:
            "The way out is cadence: upgrade one minor at a time, on a schedule, so each upgrade is small and rehearsed. Skipping minors is unsupported, and falling two or three behind means you are doing a risky catch-up under a support deadline. I'd check the provider's support window for our version, since upstream and managed services publish different timelines.\n\nSafe sequence for one cluster: first find what will break. Deprecated or removed APIs are the top failure, so I scan manifests and live objects with a tool like `pluto` or `kubent`, and read the release notes for the target version. Then upgrade the control plane, then add-ons that must match, such as CNI, CoreDNS, ingress controller and the autoscaler, then nodes. Nodes must not be newer than the control plane, which is why the order matters. For nodes I prefer replacing them with a new node group at the new version and draining the old, rather than in-place patching, because rollback is just scaling the old group back up.\n\nRollout across the fleet: dev cluster first, then staging, then a low-risk production cluster, with a soak period and the same checks each time, then the rest in batches. Control plane upgrades usually cannot be rolled back, so the canary clusters are my safety net.\n\nI'd track the fleet's version spread, days to upgrade after a release, and failed drains.",
          keyPoints: [
            'One minor at a time on a regular cadence, tied to the support window',
            'Scan for removed APIs and read release notes before starting',
            'Order: control plane, matching add-ons, then nodes',
            'Replace node groups rather than patch in place for easy rollback',
            'Canary through dev, staging and a low-risk prod cluster before the fleet',
          ],
          code: {
            lang: 'bash',
            source:
              'pluto detect-all-in-cluster --target-versions k8s=v1.31.0\npluto detect-files -d ./manifests --target-versions k8s=v1.31.0\nkubectl get nodes -o wide\nkubectl drain <node> --ignore-daemonsets --delete-emptydir-data --timeout=10m',
          },
        },
        {
          id: 'plat-upgrades-2',
          kind: 'code-bug',
          bridge: "Good. Here is the thing that stalls most node upgrades. A team's service has this policy and drains hang.",
          interviewer: 'Node drains hang forever on this service. Click the line responsible.',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata:\n  name: orders\nspec:\n  minAvailable: 3\n  selector:\n    matchLabels:\n      app: orders\n# the orders Deployment has replicas: 3",
          },
          bugLines: [6],
          explanation:
            'With 3 replicas and minAvailable 3, no pod may ever be evicted, so kubectl drain waits forever and node upgrades stall. Use maxUnavailable: 1 (or a minAvailable below the replica count) so voluntary disruptions can proceed one pod at a time. A platform-level check that flags PDBs allowing zero disruptions catches this before upgrade day.',
          fixedSource:
            "  maxUnavailable: 1",
        },
        {
          id: 'plat-upgrades-3',
          kind: 'mcq',
          bridge: "Right. And the ordering question, since people mix it up under pressure.",
          interviewer:
            'You are upgrading one cluster from one minor version to the next. Which order is correct?',
          options: [
            {
              text: 'Worker nodes first, then the control plane',
              why: 'Kubelets must not be newer than the API server. Upgrading nodes first would put them ahead of the control plane.',
            },
            {
              text: 'Control plane first, then add-ons that need to match, then worker nodes',
              why: 'Correct. The API server leads, supported add-on versions follow, and nodes catch up last within the allowed version skew.',
            },
            {
              text: 'All at once, so the versions never diverge',
              why: 'A simultaneous upgrade has no safe intermediate state and no rollback point, and removes your chance to catch problems on one layer.',
            },
            {
              text: 'Only the workloads, because the control plane is managed',
              why: 'Even on managed services, you trigger the control plane upgrade and must upgrade node groups and add-ons yourself.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Make upgrades small and routine: one minor at a time, scan for removed APIs, control plane then add-ons then nodes, and fix PDBs that block drains before upgrade day.',
    },
  ],
}
