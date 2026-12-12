import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'gitops',
  number: 9,
  title: 'GitOps, Helm & Kustomize',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '🔁',
  blurb: 'Argo CD, overlays, promotion, progressive delivery.',
  chains: [
    // ───────────────────────── A. GitOps principles ─────────────────────────
    {
      id: 'gitops-pull-push',
      title: 'GitOps principles: why pull beats push',
      level: 'warmup',
      setup:
        "You're interviewing for a platform role at a company whose CI pipeline currently runs kubectl apply against production with a long-lived kubeconfig.",
      steps: [
        {
          id: 'gitops-pull-push-1',
          kind: 'open',
          interviewer:
            'Our GitHub Actions pipeline deploys by running kubectl apply against prod using a kubeconfig stored as a secret. Walk me through what GitOps would change and why you would bother.',
          modelAnswer:
            "GitOps makes Git the source of truth for desired cluster state, and an agent inside the cluster, Argo CD or Flux, continuously pulls that state and reconciles the cluster toward it. CI stops deploying. CI builds an image and proposes a change to a config repo, and that is all it does.\n\nThe biggest win is security. With push, CI holds credentials that can mutate production, so a compromised runner or a leaked secret is a cluster compromise. With pull, the cluster reaches out to Git with a read-only credential, and nothing outside needs cluster-admin. The API server doesn't even have to be reachable from the internet.\n\nThe second win is that the agent keeps reconciling, so it detects **drift** from someone running kubectl edit by hand and can revert it. A push pipeline only acts when it runs. Third, every change is a commit, so audit, review and rollback are `git log` and `git revert`.\n\nThe cost is an extra moving part to operate, a slower feedback loop since a deploy is now eventually consistent, and a need for a separate answer for secrets. I would still migrate, starting with one non-critical service.",
          keyPoints: [
            'Desired state declared in Git, reconciled by an in-cluster agent',
            'No cluster credentials in CI; the cluster pulls with read-only Git access',
            'Continuous reconciliation detects and corrects drift',
            'Git history gives audit trail and rollback via revert',
            'Names costs: extra component, eventual consistency, secrets need a separate solution',
          ],
          code: {
            lang: 'yaml',
            caption: 'Flux flavour of the same idea: the cluster watches a repo path.',
            source:
              "apiVersion: source.toolkit.fluxcd.io/v1\nkind: GitRepository\nmetadata:\n  name: config\n  namespace: flux-system\nspec:\n  interval: 1m\n  url: https://github.com/acme/config.git\n  ref:\n    branch: main\n---\napiVersion: kustomize.toolkit.fluxcd.io/v1\nkind: Kustomization\nmetadata:\n  name: payments-prod\n  namespace: flux-system\nspec:\n  interval: 5m\n  path: ./apps/payments/overlays/prod\n  prune: true\n  sourceRef:\n    kind: GitRepository\n    name: config",
          },
        },
        {
          id: 'gitops-pull-push-2',
          kind: 'mcq',
          bridge: 'Fair, the credential story is the strongest argument. Let me check you have the whole definition straight.',
          interviewer: 'Which of these is NOT one of the core GitOps principles?',
          options: [
            {
              text: 'Desired state is declarative and versioned in Git',
              why: 'This is a core principle. The repo holds what should be running, not the steps to get there.',
            },
            {
              text: 'An agent continuously reconciles actual state toward desired state',
              why: 'This is a core principle. Continuous reconciliation is what separates GitOps from a one-shot deploy script.',
            },
            {
              text: 'The CI system applies manifests directly to the cluster after tests pass',
              why: 'This is the push model GitOps moves away from. The deployer is the in-cluster agent, so CI never needs write access to the cluster.',
            },
            {
              text: 'Changes are approved and recorded as commits or pull requests',
              why: 'This is a core principle. Git gives review, audit and rollback for free.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'gitops-pull-push-3',
          kind: 'oneword',
          bridge: 'Right. Now the failure the reconciler exists to catch.',
          interviewer:
            'An engineer runs kubectl edit on a production Deployment during an incident and forgets to put the change in Git. What is the name for the divergence between live state and the repo?',
          accepted: ['drift', 'configuration drift', 'config drift'],
          explanation:
            'Drift is live state diverging from declared state. A GitOps agent detects it by diffing and, with self-heal enabled, overwrites the manual change with what is in Git.',
        },
        {
          id: 'gitops-pull-push-4',
          kind: 'open',
          bridge: "Good. That brings up a real tension, so tell me how you'd handle it.",
          interviewer:
            "In that incident, the manual edit was actually the fix, and self-heal reverted it three minutes later and the outage came back. How do you design GitOps so emergencies don't fight the controller?",
          modelAnswer:
            "First, the emergency path should still go through Git. A revert or hotfix PR on the config repo with a fast-track approval and auto-sync is often only a minute or two, and it leaves an audit trail. That is the default I'd push for.\n\nSecond, I would make the break-glass explicit and temporary. For example, an on-call can pause auto-sync on that one application, either by disabling automated sync in the Argo CD UI or CLI, or by suspending the Flux Kustomization, make the manual fix, and then must follow up with a commit. The pause is itself visible and alerting fires if an app stays out of sync or paused beyond some period.\n\nThird, I wouldn't turn off self-heal globally to avoid this. Self-heal is the thing that gives you drift protection. I would scope exceptions narrowly, such as ignoring the replica field when an HPA owns it.\n\nI'd measure how often break-glass is used and how long apps sit out of sync. If it's frequent, the PR path is too slow and that is the thing to fix.",
          keyPoints: [
            'Prefer the fast Git path: revert or hotfix PR with expedited review',
            'Break-glass is explicit and temporary: pause sync, then reconcile Git',
            'Alert on apps paused or out of sync too long',
            'Do not disable self-heal globally; scope exceptions narrowly',
            'Treat frequent break-glass use as a signal the normal path is too slow',
          ],
        },
      ],
      takeaway:
        'GitOps trades push-time credentials for a pull agent that continuously reconciles. The win is security, drift correction and audit; the cost is another system and a deliberate break-glass path.',
    },

    // ───────────────────────── B. Argo CD sync policy ─────────────────────────
    {
      id: 'gitops-argo-sync',
      title: 'Argo CD Applications and sync policies',
      level: 'core',
      setup:
        'The interviewer is reviewing how your team configures Argo CD Applications, and wants to know whether you understand what automated sync actually does.',
      steps: [
        {
          id: 'gitops-argo-sync-1',
          kind: 'open',
          interviewer:
            'Explain what an Argo CD Application is, and what auto-sync, self-heal and prune each do. Which would you enable in dev versus prod?',
          modelAnswer:
            "An Application is a custom resource that links a **source**, a Git repo, revision and path, or a Helm chart, to a **destination**, a cluster and namespace. Argo CD renders the manifests, compares them to live state, and reports the app as Synced or OutOfSync plus a health status.\n\nThe three knobs are different. **Auto-sync** means Argo applies changes when Git changes, instead of waiting for a human to click sync. **Prune** means resources that were removed from Git are deleted from the cluster. Without it, deleting a manifest leaves an orphan running. **Self-heal** means that if live state changes without a Git change, someone edited it by hand, Argo reapplies the Git version.\n\nIn dev I would enable all three, because fast feedback and zero drift are worth more than caution. In prod I would also enable them for most apps, because self-heal and prune are the point of GitOps, but I would gate the change at the PR, with required reviewers and a protected branch. For especially risky or stateful apps, I might leave auto-sync off and require a manual sync, so a human watches the rollout. Flux has equivalent fields on its Kustomization, like `prune` and a reconcile interval.",
          keyPoints: [
            'Application links source (repo, revision, path) to destination (cluster, namespace)',
            'Auto-sync applies Git changes without a manual click',
            'Prune deletes resources removed from Git',
            'Self-heal reverts out-of-band changes to live state',
            'Gate prod through PR review rather than by disabling the controller',
          ],
          code: {
            lang: 'yaml',
            source:
              "apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  project: default\n  source:\n    repoURL: https://github.com/acme/config.git\n    targetRevision: main\n    path: apps/payments/overlays/dev\n  destination:\n    server: https://kubernetes.default.svc\n    namespace: payments\n  syncPolicy:\n    automated:\n      prune: true\n      selfHeal: true\n    syncOptions:\n      - CreateNamespace=true",
          },
        },
        {
          id: 'gitops-argo-sync-2',
          kind: 'mcq',
          bridge: "That's a clear split. Now a scenario to see if the knobs are straight in your head.",
          interviewer:
            'A teammate deletes the legacy-cron.yaml CronJob manifest from the config repo and merges the PR. Auto-sync is on with prune off. What happens to the CronJob in the cluster?',
          options: [
            {
              text: 'It is deleted on the next sync because Git no longer declares it',
              why: 'That only happens with prune enabled. Without prune, Argo CD does not delete resources that merely disappeared from Git.',
            },
            {
              text: 'It keeps running and the app shows as OutOfSync because the resource is no longer in Git',
              why: 'Correct. Without prune the extra resource is left in place, and Argo CD flags it as requiring pruning rather than removing it.',
            },
            {
              text: 'Self-heal recreates the Git version, so the CronJob is unchanged',
              why: 'Self-heal reverts changes to resources Git still declares. There is no Git version here to restore.',
            },
            {
              text: 'The sync fails with an error until the CronJob is deleted manually',
              why: 'The sync does not fail; the leftover is reported as out of sync and pending prune, but other resources still sync.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'gitops-argo-sync-3',
          kind: 'code-fill',
          bridge: 'Exactly. Let me see you write the policy for a team that wants orphans cleaned up.',
          interviewer: 'Fill in the sync policy so removed manifests are deleted, manual edits are reverted, and the namespace is created if missing.',
          lang: 'yaml',
          template:
            'syncPolicy:\n  automated:\n    prune: ___\n    selfHeal: ___\n  syncOptions:\n    - ___=true',
          blanks: [['true'], ['true'], ['CreateNamespace']],
          explanation:
            'prune: true deletes resources removed from Git, selfHeal: true reverts out-of-band edits, and the CreateNamespace=true sync option creates the destination namespace if it does not exist.',
        },
        {
          id: 'gitops-argo-sync-4',
          kind: 'code-bug',
          bridge: 'Good. Last one: a teammate wrote this, and complains orphaned resources keep piling up.',
          interviewer:
            'The team wants Git deletions to be removed from the cluster, but orphans keep accumulating. Click the line that is wrong.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  project: default\n  source:\n    repoURL: https://github.com/acme/config.git\n    targetRevision: main\n    path: apps/payments/overlays/prod\n  destination:\n    server: https://kubernetes.default.svc\n    namespace: payments\n  syncPolicy:\n    automated:\n      prune: false\n      selfHeal: true',
          },
          bugLines: [17],
          explanation:
            'prune: false means resources deleted from Git are never removed from the cluster, so orphans accumulate. Set prune: true. Teams sometimes leave it off deliberately as a safety net, but then deletions need a manual sync with pruning.',
          fixedSource:
            'apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  project: default\n  source:\n    repoURL: https://github.com/acme/config.git\n    targetRevision: main\n    path: apps/payments/overlays/prod\n  destination:\n    server: https://kubernetes.default.svc\n    namespace: payments\n  syncPolicy:\n    automated:\n      prune: true\n      selfHeal: true',
        },
      ],
      takeaway:
        'Auto-sync applies Git changes, prune removes what Git no longer declares, and self-heal reverts manual edits. Enable all three by default, and put the safety in PR review.',
    },

    // ───────────────────────── C. Sync waves and hooks ─────────────────────────
    {
      id: 'gitops-waves-hooks',
      title: 'Sync waves, hooks and health assessment',
      level: 'core',
      setup:
        'A release needs a database migration to finish before the new app version rolls out. The interviewer asks how you order that in Argo CD.',
      steps: [
        {
          id: 'gitops-waves-hooks-1',
          kind: 'open',
          interviewer:
            'We need the schema migration Job to complete before the new Deployment rolls out, and a config resource to exist before either. How do sync waves and hooks help, and how does Argo CD know a wave is done?',
          modelAnswer:
            "By default Argo CD applies everything in a sync roughly together. **Sync waves** let me order it: each resource gets an integer annotation, and Argo applies lower waves first, waits for them to be healthy, then moves on. Default is wave 0 and negatives are allowed. So a ConfigMap or Secret goes in wave -1, and the Deployment in a later wave.\n\n**Hooks** attach resources to phases of the sync: PreSync, Sync, PostSync, plus SyncFail. A migration Job as a PreSync hook runs and must succeed before the main sync begins. If it fails, the sync stops and the old version keeps serving, which is exactly what I want.\n\nArgo decides a wave is done using its **health assessment**: built-in checks for Deployments, StatefulSets, Jobs and so on, such as a Deployment having its updated replicas available. For custom resources, there is no built-in knowledge, so I would add a custom health check, written in Lua, or the wave will either not wait properly or hang.\n\nOne ordering trap: hooks run in their own phase before the main sync, so a PreSync Job cannot depend on a ConfigMap or Secret that ships in the same sync unless that resource is also a PreSync hook in an earlier wave. Second caveat: the migration must be backwards compatible with the old app version, because old pods keep running during it. Hooks give ordering, not zero-downtime schema changes.",
          keyPoints: [
            'Sync wave annotation orders resources; lower waves apply first and must be healthy',
            'PreSync, Sync, PostSync and SyncFail hooks attach work to sync phases',
            'A failed PreSync hook stops the sync, leaving the old version serving',
            'Health assessment decides when a wave is complete; CRDs may need custom health checks',
            'Migrations must be backward compatible since old pods still run',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: db-migrate\n  annotations:\n    argocd.argoproj.io/hook: PreSync\n    argocd.argoproj.io/hook-delete-policy: HookSucceeded\nspec:\n  backoffLimit: 0\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: migrate\n          image: ghcr.io/acme/payments:1.4.2\n          command: ["alembic", "upgrade", "head"]',
          },
        },
        {
          id: 'gitops-waves-hooks-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see the annotations themselves.',
          interviewer: 'Complete the annotations so this Job runs before the main sync and cleans itself up after it succeeds.',
          lang: 'yaml',
          template:
            'metadata:\n  name: db-migrate\n  annotations:\n    argocd.argoproj.io/hook: ___\n    argocd.argoproj.io/hook-delete-policy: ___',
          blanks: [['PreSync'], ['HookSucceeded']],
          explanation:
            'PreSync runs before the main manifests are applied, and a failure aborts the sync. HookSucceeded deletes the hook resource after it completes successfully so the next sync can recreate it with the same name.',
        },
        {
          id: 'gitops-waves-hooks-3',
          kind: 'mcq',
          bridge: 'Now a gotcha about ordering.',
          interviewer:
            'Resource A has sync-wave "1" and resource B has sync-wave "2". B depends on A. During a sync, what does Argo CD do?',
          options: [
            {
              text: 'Applies A, waits for it to become healthy, then applies B',
              why: 'Correct. Waves are applied in ascending order and Argo waits for each wave to be healthy before starting the next.',
            },
            {
              text: 'Applies both together and retries B until A exists',
              why: 'That is the behaviour without waves. Waves exist to avoid relying on retries.',
            },
            {
              text: 'Applies B first because higher numbers have higher priority',
              why: 'Reversed. Lower wave numbers go first.',
            },
            {
              text: 'Applies A, then B after a fixed delay regardless of A health',
              why: 'Waves are gated on health, not a timer. A wave with an unhealthy resource blocks the next one.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'gitops-waves-hooks-4',
          kind: 'open',
          bridge: 'Right. So health is the linchpin. What happens when it is wrong?',
          interviewer:
            'Our sync hangs forever on a custom resource from an operator, but the resource looks fine in the cluster. How do you debug it and fix it?',
          modelAnswer:
            "A sync that waits forever on a wave usually means Argo thinks a resource is not healthy. I'd start in the UI or with `argocd app get` to see which resource is stuck in Progressing or Degraded, then compare its `status` in the live manifest with what Argo expects.\n\nFor core kinds, health logic is built in. For a CRD from an operator, Argo recent versions ship health checks for some popular ones, but anything else has no health logic, and a resource that never reports a condition Argo understands can stay Progressing, or the opposite, be treated as healthy immediately and let the next wave start too early.\n\nThe fix is a custom health check in the `argocd-cm` ConfigMap, a small Lua script keyed by group and kind that reads `obj.status` and returns a status and message. I'd test it against real live objects, and commit it with the Argo CD configuration in Git.\n\nIf the real problem is the operator, for instance the status never gets set because its controller is crash-looping, I'd fix that first. A custom check that hides a broken operator just moves the failure to later.",
          keyPoints: [
            'Identify which resource is blocking the wave from the app view or CLI',
            'Compare live status fields against what Argo health logic expects',
            'Custom resources may lack built-in health logic',
            'Add a Lua health check in the Argo CD config, keyed by group and kind',
            'Rule out a genuinely unhealthy operator before masking it',
          ],
          code: {
            lang: 'yaml',
            caption: 'Custom health check in argocd-cm (Lua inside YAML).',
            source:
              'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: argocd-cm\n  namespace: argocd\ndata:\n  resource.customizations.health.example.com_Widget: |\n    hs = {}\n    if obj.status ~= nil and obj.status.phase == "Ready" then\n      hs.status = "Healthy"\n      hs.message = "Widget is ready"\n    else\n      hs.status = "Progressing"\n      hs.message = "Waiting for Widget"\n    end\n    return hs',
          },
        },
      ],
      takeaway:
        'Waves order resources, hooks attach work to sync phases, and health assessment is what gates each step. Custom resources often need a custom health check.',
    },

    // ───────────────────────── D. ApplicationSets ─────────────────────────
    {
      id: 'gitops-applicationset',
      title: 'ApplicationSets for many environments and clusters',
      level: 'core',
      setup:
        'The platform team now manages 30 services across dev, staging and prod and three clusters. Writing an Application by hand for each is not scaling.',
      steps: [
        {
          id: 'gitops-applicationset-1',
          kind: 'open',
          interviewer:
            'We have the same service deployed to dev, staging and prod clusters, and new clusters appear every quarter. How would you stop hand-writing Applications?',
          modelAnswer:
            "I would use an **ApplicationSet**. It is a controller and custom resource that generates Applications from a template plus a generator, so adding an environment or a cluster becomes adding data, not copying YAML.\n\nThe generators I'd reach for are the **list** generator for a small fixed set of environments, the **cluster** generator, which makes one Application for each cluster registered in Argo CD and can filter by label, the **git** generator, which creates one per directory or per config file in a repo, and **matrix** or **merge** to combine them, for example every service directory crossed with every prod cluster.\n\nFor a platform I like the git directory generator over a layout like `apps/<service>/overlays/<env>`, because a developer adds a folder and gets an app with no platform ticket.\n\nTrade-offs: a mistake in the template affects every generated app, so I'd treat the ApplicationSet like production code with review. Also, generated apps are owned by the set, so deleting one from the set deletes the apps and, if prune and finalizers are on, their resources. I would use a conservative deletion policy on production sets and test changes on a dev set first.",
          keyPoints: [
            'ApplicationSet generates Applications from a template and generators',
            'Names list, cluster, git and matrix or merge generators',
            'Adding an env or cluster becomes data, not copied YAML',
            'Template mistakes have a large blast radius; review and stage them',
            'Notes deletion behaviour of generated apps',
          ],
          code: {
            lang: 'yaml',
            source:
              "apiVersion: argoproj.io/v1alpha1\nkind: ApplicationSet\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  generators:\n    - clusters:\n        selector:\n          matchLabels:\n            env: prod\n  template:\n    metadata:\n      name: 'payments-{{name}}'\n    spec:\n      project: default\n      source:\n        repoURL: https://github.com/acme/config.git\n        targetRevision: main\n        path: apps/payments/overlays/prod\n      destination:\n        server: '{{server}}'\n        namespace: payments",
          },
        },
        {
          id: 'gitops-applicationset-2',
          kind: 'mcq',
          bridge: 'Sensible. Which generator fits which job?',
          interviewer:
            'You want one Application for every directory under apps/ in the config repo, so a new service appears automatically when its folder is merged. Which generator fits best?',
          options: [
            {
              text: 'List generator',
              why: 'A list is a static set of elements written in the ApplicationSet itself, so adding a service still needs an edit to the set.',
            },
            {
              text: 'Cluster generator',
              why: 'This iterates over clusters registered in Argo CD, not over directories in a repo.',
            },
            {
              text: 'Git directory generator',
              why: 'Correct. It scans a repo path for directories (or files) and creates one Application per match, so new folders appear automatically.',
            },
            {
              text: 'Pull request generator',
              why: 'This creates apps for open pull requests, useful for preview environments, not for permanent per-service apps.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'gitops-applicationset-3',
          kind: 'code-fill',
          bridge: 'Right. Write the small version for two environments.',
          interviewer: 'Fill in the generator type and the template parameter so each environment gets a uniquely named Application.',
          lang: 'yaml',
          template:
            "spec:\n  generators:\n    - ___:\n        elements:\n          - env: dev\n          - env: prod\n  template:\n    metadata:\n      name: 'payments-{{___}}'",
          blanks: [['list'], ['env']],
          explanation:
            'The list generator takes literal elements, and each key in an element becomes a template parameter. {{env}} substitutes the value so the generated Applications are named payments-dev and payments-prod.',
        },
        {
          id: 'gitops-applicationset-4',
          kind: 'code-bug',
          bridge: 'Last one. A teammate sets this up and only one environment ever shows up.',
          interviewer:
            'This ApplicationSet is meant to produce one Application per environment, but only one appears and the controller reports a conflict. Click the buggy line.',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: argoproj.io/v1alpha1\nkind: ApplicationSet\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  generators:\n    - list:\n        elements:\n          - env: dev\n          - env: prod\n  template:\n    metadata:\n      name: payments\n    spec:\n      project: default\n      source:\n        repoURL: https://github.com/acme/config.git\n        targetRevision: main\n        path: 'apps/payments/overlays/{{env}}'\n      destination:\n        server: https://kubernetes.default.svc\n        namespace: 'payments-{{env}}'",
          },
          bugLines: [14],
          explanation:
            "The Application name is a fixed string, so both generated Applications want the same name and collide. Include a parameter in the name, such as 'payments-{{env}}'.",
          fixedSource:
            "apiVersion: argoproj.io/v1alpha1\nkind: ApplicationSet\nmetadata:\n  name: payments\n  namespace: argocd\nspec:\n  generators:\n    - list:\n        elements:\n          - env: dev\n          - env: prod\n  template:\n    metadata:\n      name: 'payments-{{env}}'\n    spec:\n      project: default\n      source:\n        repoURL: https://github.com/acme/config.git\n        targetRevision: main\n        path: 'apps/payments/overlays/{{env}}'\n      destination:\n        server: https://kubernetes.default.svc\n        namespace: 'payments-{{env}}'",
        },
      ],
      takeaway:
        'ApplicationSets turn environments and clusters into data. Pick the generator that matches where the variation lives, and make sure each generated name is unique.',
    },

    // ───────────────────────── E. Helm basics ─────────────────────────
    {
      id: 'gitops-helm-basics',
      title: 'Helm charts, values layering and rendering',
      level: 'warmup',
      setup:
        'The interviewer is checking whether you can actually use Helm day to day, not just helm install from a README.',
      steps: [
        {
          id: 'gitops-helm-basics-1',
          kind: 'open',
          interviewer:
            'Describe the structure of a Helm chart and how values layering works. If a value is set in values.yaml, in an environment file and with --set, which wins?',
          modelAnswer:
            "A chart is a directory with `Chart.yaml` for metadata and dependencies, a `values.yaml` of defaults, and a `templates/` directory of Go-templated Kubernetes manifests, plus `_helpers.tpl` for named template snippets. Optional extras are a `charts/` folder for subcharts, a `values.schema.json` for validating input, and `templates/NOTES.txt`.\n\nValues layer from low to high precedence. The chart's own `values.yaml` is the base, then each `-f` file in the order given, so later files override earlier ones, and finally `--set` flags win. Maps are merged key by key, but **lists are replaced whole**, which surprises people.\n\nSo in your example, `--set` wins, then the environment file, then the chart default.\n\nMy habit is to keep a small per-environment values file in Git and avoid `--set` in anything automated, so the repo shows exactly what is deployed. I would also add a `values.schema.json` so a typo like `replicaCount: three` fails at lint time instead of at render time, and run `helm lint` and `helm template` in CI.",
          keyPoints: [
            'Chart.yaml, values.yaml, templates/, _helpers.tpl, optional subcharts and schema',
            'Precedence: chart defaults, then -f files in order, then --set',
            'Maps merge; lists are replaced wholesale',
            'Prefer values files in Git over --set for reproducibility',
            'values.schema.json and helm lint catch bad input early',
          ],
          code: {
            lang: 'bash',
            source:
              'helm lint ./charts/payments -f values/prod.yaml\nhelm template payments ./charts/payments -f values/base.yaml -f values/prod.yaml --set image.tag=1.4.2 > rendered.yaml',
          },
        },
        {
          id: 'gitops-helm-basics-2',
          kind: 'oneword',
          bridge: 'Correct on precedence. Now the most useful debugging command.',
          interviewer:
            'Which helm subcommand renders a chart to plain YAML locally, without contacting a cluster or creating a release?',
          accepted: ['helm template', 'template'],
          explanation:
            'helm template renders the chart client side and prints manifests. It does not install anything, which makes it the right tool for CI checks, diffs, and the same rendering step Argo CD performs for a Helm source.',
        },
        {
          id: 'gitops-helm-basics-3',
          kind: 'mcq',
          bridge: 'Good. Compare that with the imperative side.',
          interviewer:
            'In a pipeline you want one idempotent command that installs the release if it does not exist and upgrades it otherwise, rolling back automatically if it fails. Which is best?',
          options: [
            {
              text: 'helm install, falling back to helm upgrade if it errors',
              why: 'This is fragile scripting around errors. helm upgrade --install handles both cases in one idempotent call.',
            },
            {
              text: 'helm upgrade --install --atomic --wait',
              why: 'Correct. --install creates the release if missing, --wait blocks until resources are ready, and --atomic rolls back if the upgrade fails (Helm 4 renames it --rollback-on-failure, so check your version).',
            },
            {
              text: 'helm template | kubectl apply -f -',
              why: 'This works, but it bypasses Helm release tracking, so there is no release history, rollback or hooks as Helm defines them.',
            },
            {
              text: 'helm rollback followed by helm install',
              why: 'Rollback reverts an existing release and is not an install path. Chaining them does not do what is described.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'gitops-helm-basics-4',
          kind: 'code-bug',
          bridge: 'Now a template bug I see in reviews all the time.',
          interviewer:
            'This chart renders fine, but kubectl rejects the Deployment with an error about a number where a string is expected. Click the line.',
          code: {
            lang: 'yaml',
            source:
              'containers:\n  - name: app\n    image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"\n    env:\n      - name: PORT\n        value: {{ .Values.port }}',
          },
          bugLines: [6],
          explanation:
            'With port: 8080 in values, the template renders value: 8080 as a YAML integer, but env values must be strings. Pipe it through quote, as in {{ .Values.port | quote }}. Quote anything that must be a string, such as numbers, booleans and versions like 1.20.',
          fixedSource:
            'containers:\n  - name: app\n    image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"\n    env:\n      - name: PORT\n        value: {{ .Values.port | quote }}',
        },
      ],
      takeaway:
        'Know the chart layout, the values precedence (lists replace, maps merge), and use helm template and lint to see exactly what will be applied. Quote values that must be strings.',
    },

    // ───────────────────────── F. Helm pitfalls ─────────────────────────
    {
      id: 'gitops-helm-pitfalls',
      title: 'Helm templating pitfalls and Helm under Argo CD',
      level: 'deep',
      setup:
        'The interviewer inherited an in-house chart with 400 lines of nested conditionals and wants your judgement on Helm in a GitOps setup.',
      steps: [
        {
          id: 'gitops-helm-pitfalls-1',
          kind: 'open',
          interviewer:
            'Our internal chart has deeply nested ifs, range loops and a values file nobody dares touch. Why does Helm templating get like this, and what would you do about it?',
          modelAnswer:
            "Helm templates are text templating over YAML, not structured data. Whitespace and indentation are your problem, so you end up with `nindent`, `toYaml` and `with` blocks, and mistakes only show up as invalid YAML after rendering. Every feature a team wants becomes another values flag with an `if` around it, until the chart is its own programming language with no types, no tests, and an enormous values surface.\n\nWhat I'd do depends on who consumes the chart. If it's our own service, I'd shrink it: delete flags nobody uses, add `values.schema.json`, add `helm template` snapshots in CI so any change shows a rendered diff, and keep one chart for many services, because a shared chart means one well-tested template.\n\nIf the variation between environments is mostly small patches, I'd move to **Kustomize** overlays over plain YAML or a minimal chart, because patches are easier to read than conditionals.\n\nFor third-party software I'd still use the vendor chart and override values, pinned to a version. The principle is that charts are good for distribution and bad for heavy per-environment logic.",
          keyPoints: [
            'Text templating over YAML makes indentation and quoting error-prone',
            'Flags and conditionals accumulate until the chart is an untyped program',
            'Mitigate with schema validation and rendered-diff checks in CI',
            'Consider Kustomize for environment variance',
            'Use vendor charts pinned to a version for third-party software',
          ],
        },
        {
          id: 'gitops-helm-pitfalls-2',
          kind: 'code-fill',
          bridge: 'Agreed, tests on the rendered output matter. Here is one more classic pitfall to fix.',
          interviewer:
            'Editing a ConfigMap does not restart the pods that consume it. Fill in the annotation that changes the pod template whenever the ConfigMap changes.',
          lang: 'yaml',
          template:
            'spec:\n  template:\n    metadata:\n      annotations:\n        checksum/config: {{ include (print $.Template.BasePath "/___") . | ___ }}',
          blanks: [['configmap.yaml'], ['sha256sum']],
          explanation:
            'Hashing the rendered ConfigMap template into a pod annotation changes the pod spec whenever the config changes, which triggers a rolling update. Without it, Deployments do not restart on ConfigMap content changes.',
        },
        {
          id: 'gitops-helm-pitfalls-3',
          kind: 'mcq',
          bridge: 'Now how Argo CD treats Helm, which people often misunderstand.',
          interviewer: 'When an Argo CD Application points at a Helm chart, how is the chart applied?',
          options: [
            {
              text: 'Argo CD runs helm install and stores a Helm release secret in the namespace',
              why: 'Argo CD does not manage releases this way. Helm release history is not what tracks the app.',
            },
            {
              text: 'Argo CD renders the chart with the equivalent of helm template and applies the resulting manifests itself',
              why: 'Correct. Argo CD tracks the rendered manifests, so there is no Helm release object, and things like lookup do not see the cluster. Helm hooks are mapped onto Argo hooks, roughly.',
            },
            {
              text: 'Argo CD delegates to the helm CLI on each node',
              why: 'Nothing runs on worker nodes. Rendering happens inside Argo CD, in its repo server.',
            },
            {
              text: 'Argo CD only supports Helm if a Tiller server is installed',
              why: 'Tiller was removed in Helm 3 and has nothing to do with Argo CD.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'gitops-helm-pitfalls-4',
          kind: 'open',
          bridge: 'Yes, and that has consequences. Think through one.',
          interviewer:
            'A chart in our fleet uses Helm lookup to read an existing Secret and generates a random password if none exists. It works with helm install but behaves strangely under Argo CD. Why, and what would you do?',
          modelAnswer:
            "Under Argo CD the chart is rendered like `helm template`, with no live cluster access during rendering, so `lookup` returns an empty result. The template then believes no Secret exists and generates a new random value on every render. Argo compares that to live state, sees a diff, and either shows permanent OutOfSync, or with auto-sync keeps rotating the password and breaking the app.\n\nIt is a symptom of a bigger point: with GitOps the render must be deterministic, a pure function of Git. Anything non-deterministic, like `randAlphaNum` or `now`, is a bug there.\n\nMy fix is to take secret generation out of the chart. Create the credential with External Secrets Operator or Sealed Secrets, or let the dependent system, such as a managed database, own it, and have the chart only reference the Secret by name. If I truly must generate something, I'd use a one-time Job that creates it if absent, rather than the template.\n\nI would also add a CI step that renders twice and diffs the results, to catch non-determinism before it reaches the cluster.",
          keyPoints: [
            'Argo CD renders without cluster access, so lookup returns empty',
            'Random or time-based template functions make renders non-deterministic',
            'Result is permanent OutOfSync or repeated rotation',
            'Move secret generation to ESO, Sealed Secrets or the owning system',
            'CI check: render twice and compare',
          ],
        },
      ],
      takeaway:
        'Helm is a great packaging format and a poor place for heavy logic. Under GitOps the render has to be deterministic, so no lookups or random values in templates.',
    },

    // ───────────────────────── G. Kustomize ─────────────────────────
    {
      id: 'gitops-kustomize',
      title: 'Kustomize bases, overlays and patches',
      level: 'core',
      setup:
        'The config repo currently has three copy-pasted directories of YAML for dev, staging and prod, and they have drifted apart.',
      steps: [
        {
          id: 'gitops-kustomize-1',
          kind: 'open',
          interviewer:
            'Explain Kustomize bases and overlays, how patches work, and when you would choose it over Helm.',
          modelAnswer:
            "Kustomize works on plain, valid YAML with no templating. A **base** holds the common manifests plus a `kustomization.yaml` listing them. An **overlay** per environment, say `overlays/prod`, references the base under `resources` and layers changes on top: a different namespace, a name prefix, image tags through the `images` field, config generators, and **patches**.\n\nPatches come in two flavours. A strategic merge patch is a partial manifest that is merged by Kubernetes-aware rules, so containers merge by name. A JSON 6902 patch is an explicit list of add, replace and remove operations on paths, which is the tool when you need to touch a list item precisely. Newer versions put both under the `patches` field with a `target` selector.\n\nI choose Kustomize when I own the manifests and environments differ by small deltas: replica counts, resource limits, an image tag, an ingress host. Everything stays diffable and reviewable and there's no hidden logic.\n\nI choose Helm when I distribute software to others or need real parameterisation and dependencies. The two combine well: Kustomize can inflate a Helm chart, and Argo CD supports both. The weakness of Kustomize is that it isn't good at heavy conditional logic.",
          keyPoints: [
            'Base holds common manifests; overlays reference it and apply changes',
            'Overlay features: namespace, prefix, images, generators, patches',
            'Strategic merge vs JSON 6902 patches and when each fits',
            'Best for small per-environment deltas over plain YAML',
            'Helm for distribution and parameterisation; the two can be combined',
          ],
          code: {
            lang: 'yaml',
            caption: 'overlays/prod/kustomization.yaml',
            source:
              'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nnamespace: payments-prod\nresources:\n  - ../../base\nimages:\n  - name: ghcr.io/acme/payments\n    newTag: 1.4.2\npatches:\n  - path: replicas-patch.yaml\n    target:\n      kind: Deployment\n      name: payments',
          },
        },
        {
          id: 'gitops-kustomize-2',
          kind: 'code-fill',
          bridge: 'Good. Write the core of a prod overlay.',
          interviewer: 'Complete the overlay so it builds on the base two directories up and pins the image tag.',
          lang: 'yaml',
          template:
            'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nresources:\n  - ___\nimages:\n  - name: ghcr.io/acme/payments\n    ___: 1.4.2',
          blanks: [['../../base', '../../base/'], ['newTag']],
          explanation:
            'resources points at the base directory relative to the overlay, so overlays/prod reaches base with ../../base. The images transformer rewrites the tag for the named image with newTag, without editing the base manifests.',
        },
        {
          id: 'gitops-kustomize-3',
          kind: 'code-bug',
          bridge: 'Fine. A teammate lays out the repo like this and kustomize build fails.',
          interviewer:
            'The repo has base/ and overlays/prod/ side by side at the top level. This file lives at overlays/prod/kustomization.yaml and the build cannot find the resources. Click the line.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nnamespace: payments-prod\nresources:\n  - ../base\npatches:\n  - path: replicas-patch.yaml',
          },
          bugLines: [5],
          explanation:
            'Paths are relative to the kustomization file. From overlays/prod, ../base resolves to overlays/base, which does not exist. The base is two levels up, so use ../../base.',
          fixedSource:
            'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nnamespace: payments-prod\nresources:\n  - ../../base\npatches:\n  - path: replicas-patch.yaml',
        },
        {
          id: 'gitops-kustomize-4',
          kind: 'mcq',
          bridge: 'Last one, on the patch semantics.',
          interviewer:
            'The base Deployment has two containers, app and sidecar. Your overlay needs to change only the app container image tag and leave the sidecar alone. What is the cleanest approach?',
          options: [
            {
              text: 'A strategic merge patch naming only the app container, or the images field',
              why: 'Correct. Strategic merge merges container lists by name, so the sidecar is kept. The images transformer is even simpler for tag-only changes.',
            },
            {
              text: 'A plain JSON merge patch (RFC 7386) with a containers list containing only app',
              why: 'JSON merge patch replaces arrays wholesale, so this would remove the sidecar.',
            },
            {
              text: 'Copy the whole Deployment into the overlay and edit it',
              why: 'This works but duplicates the base and defeats the point of overlays, so the copies drift apart.',
            },
            {
              text: 'Delete the sidecar in the overlay and add it back with the new tag',
              why: 'Needless and error-prone. Merge semantics exist to avoid this.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Kustomize layers small, reviewable deltas over plain YAML. Mind relative paths, and know that strategic merge keys lists by name while plain JSON merge replaces them.',
    },

    // ───────────────────────── H. Repo strategy and promotion ─────────────────────────
    {
      id: 'gitops-repo-promotion',
      title: 'App repo vs config repo and environment promotion',
      level: 'core',
      setup:
        'The interviewer wants to see how code changes become cluster changes in your GitOps design, end to end.',
      steps: [
        {
          id: 'gitops-repo-promotion-1',
          kind: 'open',
          interviewer:
            'Design the flow from a merged commit in the app repo to running in prod. Do you keep manifests in the app repo or a separate config repo, and how do changes get promoted from dev to staging to prod?',
          modelAnswer:
            "I'd use a **separate config repo** for deployment manifests. Reasons: config changes like a replica count shouldn't trigger application builds, and app commits shouldn't be mixed up with deployment history. Access can differ too, since developers can open PRs against the config repo while only the platform or release group approves prod paths. And it stops CI from committing back to the app repo and triggering itself.\n\nThe flow: a merge to the app repo main runs CI, which tests, builds an image once, tags it with the commit SHA, pushes it, and then opens a **PR to the config repo** bumping the tag in the dev overlay. Argo CD syncs dev once merged, and the dev PR can auto-merge.\n\nPromotion to staging and prod is then another PR that copies the same tag, the same immutable artifact, into the next overlay. Prod needs a human approval through CODEOWNERS and branch protection, plus checks like passing staging health.\n\nI prefer a **directory per environment** on one branch over a branch per environment, because branches drift and merges between them get confusing. Directories make a promotion a small, readable diff. I would track lead time from merge to prod and the PR's age to find bottlenecks.",
          keyPoints: [
            'Separate config repo avoids build loops and mixes of concerns, with separate access',
            'CI builds once and opens a PR bumping the image tag in the config repo',
            'Promotion is a PR that moves the same immutable tag to the next environment',
            'Prod gated by approvals, CODEOWNERS and protected branches',
            'Directory per environment preferred over branch per environment',
          ],
          code: {
            lang: 'bash',
            caption: 'CI step that proposes the tag bump.',
            source:
              'git clone https://x-access-token:${CONFIG_REPO_TOKEN}@github.com/acme/config.git\ncd config\ngit switch -c bump/payments-${GITHUB_SHA}\ncd apps/payments/overlays/dev\nkustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:${GITHUB_SHA}\ncd -\ngit commit -am "payments: deploy ${GITHUB_SHA} to dev"\ngit push -u origin HEAD\ngh pr create --fill --base main',
          },
        },
        {
          id: 'gitops-repo-promotion-2',
          kind: 'mcq',
          bridge: 'Why directories rather than branches, in one choice?',
          interviewer: 'Which is the main problem with using a long-lived branch per environment (dev, staging, prod) in the config repo?',
          options: [
            {
              text: 'Argo CD cannot watch more than one branch',
              why: 'Argo CD can track any branch per Application. This is not a technical limit.',
            },
            {
              text: 'Branches diverge over time, so promotion becomes merges with conflicts and environment-specific changes get lost or accidentally promoted',
              why: 'Correct. A promotion should be a small intentional diff, and merges between long-lived branches carry unrelated differences with them.',
            },
            {
              text: 'Git does not allow more than three branches in a repo',
              why: 'There is no such limit. Git supports many thousands of branches.',
            },
            {
              text: 'Branches cannot be protected with review rules',
              why: 'Branch protection is exactly how many teams gate their prod branch. The issue is divergence, not protection.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'gitops-repo-promotion-3',
          kind: 'oneword',
          bridge: 'Agreed. Now on the automation side of the tag bump.',
          interviewer:
            'Besides a CI job opening a PR, name the Argo-ecosystem component that watches a container registry for new tags and writes the new version back to Git or to the Application.',
          accepted: [
            'argocd image updater',
            'argo cd image updater',
            'argo image updater',
            'image updater',
            'argocd-image-updater',
          ],
          explanation:
            'Argo CD Image Updater polls registries for new tags matching a policy and updates the app, either by committing to Git or by changing the Application parameters. Flux has comparable image automation controllers. I prefer the Git write-back mode so Git stays the source of truth, but a PR from CI gives better review.',
        },
        {
          id: 'gitops-repo-promotion-4',
          kind: 'open',
          bridge: 'Good. One more failure mode that bites in practice.',
          interviewer:
            'Staging passed, but when promoting to prod a different image got deployed than the one tested. How can that happen, and how do you make it impossible?',
          modelAnswer:
            "The usual causes are **mutable tags**. If a pipeline deploys `latest` or a branch-named tag, or if CI rebuilds the image for each environment, then staging and prod can run different bits under the same name. Another cause is a registry tag being overwritten after the fact.\n\nTo make it impossible I'd enforce **build once, promote the same artifact**. CI builds one image per commit and tags it with the commit SHA. The promotion PR only changes the tag or, even better, the **digest**, `image@sha256:...`, which cannot be repointed. I'd turn on immutable tags in the registry too, as another layer.\n\nI'd also verify at the cluster: an admission policy, such as Kyverno or a similar policy engine, can require images to be referenced by digest or to carry a valid signature from our pipeline, so that nothing unreviewed can run even if someone edits a manifest by hand.\n\nAnd the promotion PR can include an automated check that the digest in prod equals the one that passed staging, which makes the guarantee explicit instead of assumed.",
          keyPoints: [
            'Root cause is mutable tags or per-environment rebuilds',
            'Build once, promote the same artifact by SHA tag or digest',
            'Immutable tags in the registry as a second layer',
            'Admission policy to require digests or signatures',
            'Promotion PR check that prod digest equals what passed staging',
          ],
        },
      ],
      takeaway:
        'Separate config repo, directory per environment, one immutable artifact promoted by PR. The prod diff should be a tag or digest change and nothing else.',
    },

    // ───────────────────────── I. Secrets in GitOps ─────────────────────────
    {
      id: 'gitops-secrets',
      title: 'Secrets in a GitOps repo',
      level: 'core',
      setup:
        'The config repo is going to be readable by every engineer, and the interviewer asks where the database password goes.',
      steps: [
        {
          id: 'gitops-secrets-1',
          kind: 'open',
          interviewer:
            'Everything is in Git, but the database password cannot be. Compare Sealed Secrets, External Secrets Operator and SOPS, and tell me which you would pick.',
          modelAnswer:
            "All three keep plaintext out of Git, but they differ in where the secret lives.\n\n**Sealed Secrets** encrypts a Secret with the cluster controller's public key using `kubeseal`. The encrypted SealedSecret is safe to commit, and only that cluster's controller can decrypt it. It's simple, but the ciphertext is tied to a cluster, so rotating a value means re-sealing, and you must back up the controller's key or you lose the ability to decrypt after a rebuild.\n\n**SOPS** encrypts values in a file with a KMS key or age, and a tool decrypts at deploy time. Flux supports it natively, and Argo CD needs a plugin such as KSOPS. It works well for small teams and keeps the diff readable, since only values are encrypted.\n\n**External Secrets Operator** commits no secret at all, only a reference to one in AWS Secrets Manager, Vault or similar. The operator fetches it and creates the Kubernetes Secret, and refreshes it on an interval.\n\nI'd pick ESO when there is already a secret manager, because rotation, access control and audit stay in one place and Git holds only pointers. I'd pick Sealed Secrets or SOPS for small setups with no external store. Either way, remember the resulting Kubernetes Secret is only base64 inside the cluster, so lock down RBAC and consider etcd encryption.",
          keyPoints: [
            'Sealed Secrets: encrypted with cluster key, commit ciphertext, back up the controller key',
            'SOPS: encrypts values with KMS or age, needs Flux support or an Argo plugin',
            'ESO: Git holds only references; the operator syncs from an external secret manager',
            'Recommends ESO when a secret manager exists, others for small setups',
            'Notes in-cluster Secrets are base64, so RBAC and etcd encryption still matter',
          ],
        },
        {
          id: 'gitops-secrets-2',
          kind: 'mcq',
          bridge: 'Reasonable. Now a rotation scenario to test the difference.',
          interviewer:
            'The database password is rotated in AWS Secrets Manager. With ESO configured with a refresh interval, what happens to the Kubernetes Secret and the pods?',
          options: [
            {
              text: 'The Secret is updated at the next refresh, but pods using it as an environment variable keep the old value until they restart',
              why: 'Correct. ESO refreshes the Secret object. Env vars are read at container start, so pods need a restart, while mounted secret volumes eventually update.',
            },
            {
              text: 'Nothing changes until someone commits a new SealedSecret',
              why: 'That describes Sealed Secrets. With ESO the source of truth is the external store, not Git.',
            },
            {
              text: 'ESO restarts every pod that references the Secret automatically',
              why: 'ESO does not restart workloads. A reloader controller or a rollout is needed for that.',
            },
            {
              text: 'The Git repo is updated with the new password by ESO',
              why: 'ESO never writes secrets to Git, which is the whole point of the design.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'gitops-secrets-3',
          kind: 'code-fill',
          bridge: 'Yes, rotation needs a restart story. Show me the manifest.',
          interviewer: 'Complete the ExternalSecret so it reads the password from a cluster-wide store.',
          lang: 'yaml',
          template:
            'apiVersion: external-secrets.io/v1beta1\nkind: ExternalSecret\nmetadata:\n  name: payments-db\nspec:\n  refreshInterval: 1h\n  secretStoreRef:\n    name: aws-secrets-manager\n    kind: ___\n  target:\n    name: payments-db\n  data:\n    - secretKey: password\n      ___:\n        key: prod/payments/db',
          blanks: [['ClusterSecretStore', 'SecretStore'], ['remoteRef']],
          explanation:
            'secretStoreRef.kind selects a namespaced SecretStore or a cluster-wide ClusterSecretStore, and remoteRef points at the key in the external store. The apiVersion differs between ESO releases (recent ones serve external-secrets.io/v1 and are retiring v1beta1), so check the one installed.',
        },
        {
          id: 'gitops-secrets-4',
          kind: 'code-bug',
          bridge: 'Last, a review comment I would write on a PR.',
          interviewer:
            'A teammate says the password is obfuscated, so committing this Secret to the config repo is fine. Click the line that is the problem.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: v1\nkind: Secret\nmetadata:\n  name: payments-db\n  namespace: payments\ntype: Opaque\ndata:\n  password: cGFzc3dvcmQxMjM=',
          },
          bugLines: [8],
          explanation:
            'Base64 is an encoding, not encryption, and anyone with repo read access can decode it in one command. Replace the plaintext Secret with a SealedSecret, a SOPS-encrypted file or an ExternalSecret reference, and rotate the exposed password since it is in Git history.',
          fixedSource:
            'apiVersion: external-secrets.io/v1beta1\nkind: ExternalSecret\nmetadata:\n  name: payments-db\n  namespace: payments\nspec:\n  secretStoreRef:\n    name: aws-secrets-manager\n    kind: ClusterSecretStore\n  target:\n    name: payments-db\n  data:\n    - secretKey: password\n      remoteRef:\n        key: prod/payments/db',
        },
      ],
      takeaway:
        'Git should hold ciphertext or references, never plaintext or base64. ESO fits when a secret manager exists; Sealed Secrets and SOPS fit smaller setups. Plan for rotation and restarts.',
    },

    // ───────────────────────── J. Progressive delivery ─────────────────────────
    {
      id: 'gitops-rollouts',
      title: 'Progressive delivery with Argo Rollouts',
      level: 'deep',
      setup:
        'A bad release took down checkout last month. The interviewer wants to know how you would make rollouts safer without slowing teams down.',
      steps: [
        {
          id: 'gitops-rollouts-1',
          kind: 'open',
          interviewer:
            'How would you roll out a risky change to the checkout service so that bad releases abort themselves? Walk me through canary with metric analysis in Argo Rollouts.',
          modelAnswer:
            "I'd replace the Deployment with an Argo Rollouts **Rollout**, which has the same pod template plus a strategy section. For a canary I define steps: send 10 percent of traffic to the new version, pause, run analysis, then 50 percent, then full.\n\nThe automatic part is the **AnalysisTemplate**. It runs a query, usually against Prometheus, for example the 5xx ratio of the canary pods or latency at p95, evaluates a success condition, and tolerates a failure limit. If the analysis fails, the Rollout aborts and shifts traffic back to the stable version without a human. Analysis can run as a step or in the background throughout.\n\nTraffic shaping matters. Without a traffic router, the weight is approximated by the ratio of canary to stable pods, which is coarse. With an ingress controller or service mesh integration, such as NGINX, Istio or the AWS load balancer controller, I get exact percentages.\n\nI'd choose metrics tied to the SLO, require a minimum request volume so a quiet canary doesn't pass by default, and keep blue/green for cases where I need a full-environment smoke test before switching. I'd measure change failure rate and time to rollback.",
          keyPoints: [
            'Rollout replaces Deployment and adds canary steps',
            'AnalysisTemplate queries metrics (e.g. Prometheus) and aborts on failure',
            'Traffic routing integration gives exact weights; otherwise pod ratio approximates',
            'Metrics should reflect the SLO and need enough traffic to be meaningful',
            'Blue/green as an alternative for pre-switch testing',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: argoproj.io/v1alpha1\nkind: Rollout\nmetadata:\n  name: checkout\nspec:\n  replicas: 6\n  selector:\n    matchLabels:\n      app: checkout\n  strategy:\n    canary:\n      steps:\n        - setWeight: 10\n        - pause: { duration: 5m }\n        - analysis:\n            templates:\n              - templateName: error-rate\n        - setWeight: 50\n        - pause: { duration: 10m }\n  template:\n    metadata:\n      labels:\n        app: checkout\n    spec:\n      containers:\n        - name: checkout\n          image: ghcr.io/acme/checkout:2.7.0',
          },
        },
        {
          id: 'gitops-rollouts-2',
          kind: 'mcq',
          bridge: 'Good. How do you choose between the two strategies?',
          interviewer: 'When is blue/green a better fit than canary?',
          options: [
            {
              text: 'When you want the new version to receive a small fraction of real traffic first',
              why: 'That describes canary. Blue/green switches all traffic at once after the new version is ready.',
            },
            {
              text: 'When you want a full parallel copy of the new version to run smoke tests against before an instant switch, and can afford double capacity briefly',
              why: 'Correct. Blue/green trades extra capacity for a clean pre-switch test and fast cutover and rollback.',
            },
            {
              text: 'When you have no readiness probes',
              why: 'Readiness probes matter for both. Their absence is a problem to fix, not a reason to choose a strategy.',
            },
            {
              text: 'When the service is stateful and cannot tolerate two versions running together',
              why: 'Blue/green still runs two versions at once, though briefly and without shared user traffic. Schema compatibility is still required.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'gitops-rollouts-3',
          kind: 'code-fill',
          bridge: 'Right. Fill in the canary steps.',
          interviewer: 'Complete the steps: 10 percent traffic first, then run the error-rate analysis.',
          lang: 'yaml',
          template:
            'strategy:\n  canary:\n    steps:\n      - ___: 10\n      - pause: { duration: 5m }\n      - ___:\n          templates:\n            - templateName: error-rate\n      - setWeight: 50',
          blanks: [['setWeight'], ['analysis']],
          explanation:
            'setWeight sets the percentage of traffic or replicas going to the canary, and an analysis step runs the referenced AnalysisTemplate. If the analysis fails, the rollout aborts.',
        },
        {
          id: 'gitops-rollouts-4',
          kind: 'code-bug',
          bridge: 'Now a review: this template is meant to abort on a high error rate, but bad canaries keep passing.',
          interviewer:
            'The query returns the ratio of 5xx responses. Bad releases are never aborted and good ones sometimes fail. Click the line with the bug.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: argoproj.io/v1alpha1\nkind: AnalysisTemplate\nmetadata:\n  name: error-rate\nspec:\n  metrics:\n    - name: error-rate\n      interval: 1m\n      failureLimit: 1\n      successCondition: result[0] >= 0.01\n      provider:\n        prometheus:\n          address: http://prometheus.monitoring:9090\n          query: sum(rate(http_requests_total{app="checkout",code=~"5.."}[2m])) / sum(rate(http_requests_total{app="checkout"}[2m]))',
          },
          bugLines: [10],
          explanation:
            'The query is an error ratio, so success means it stays low. The condition >= 0.01 succeeds when more than 1 percent of requests fail, which is inverted. Use result[0] <= 0.01. Also consider guarding against an empty result when traffic is too low.',
          fixedSource:
            'apiVersion: argoproj.io/v1alpha1\nkind: AnalysisTemplate\nmetadata:\n  name: error-rate\nspec:\n  metrics:\n    - name: error-rate\n      interval: 1m\n      failureLimit: 1\n      successCondition: result[0] <= 0.01\n      provider:\n        prometheus:\n          address: http://prometheus.monitoring:9090\n          query: sum(rate(http_requests_total{app="checkout",code=~"5.."}[2m])) / sum(rate(http_requests_total{app="checkout"}[2m]))',
        },
      ],
      takeaway:
        'Canary with metric analysis makes rollback automatic. Get the success condition direction right, tie it to SLO-like metrics, and make sure there is enough traffic for the signal to mean something.',
    },

    // ───────────────────────── K. Drift, HPA conflicts, bootstrapping ─────────────────────────
    {
      id: 'gitops-drift-bootstrap',
      title: 'Drift edge cases, app-of-apps and rebuilding from Git',
      level: 'deep',
      setup:
        'You are demonstrating self-heal to the interviewer when an HPA starts fighting Argo CD, and then they ask how you would recover the whole cluster.',
      steps: [
        {
          id: 'gitops-drift-bootstrap-1',
          kind: 'open',
          interviewer:
            'We have an HPA scaling a Deployment, and the Git manifest says replicas: 3. Argo CD keeps showing the app OutOfSync and, with self-heal on, keeps resetting the replica count. What is going on and how do you fix it?',
          modelAnswer:
            "Two controllers own the same field. The HPA writes `spec.replicas` on the Deployment to match load, and Git declares 3. Argo CD sees live differ from desired, flags drift, and self-heal reapplies 3. Then the HPA scales it back up, and they fight, causing churn and sometimes scaling the service down during a traffic spike.\n\nThe cleanest fix is to make Git not own the field. I'd remove `replicas` from the Deployment manifest so there is no desired value to compare against. If the base needs it, for instance for a non-autoscaled environment, I'd use a Kustomize patch to remove it from overlays that have an HPA.\n\nThe alternative is telling Argo to ignore the difference with `ignoreDifferences` on `/spec/replicas` for Deployments. Then I'd also set the sync option `RespectIgnoreDifferences=true` so that a sync triggered by another change doesn't overwrite the field either.\n\nThe general lesson is that for any field a controller legitimately mutates, such as replicas, injected sidecars, or CA bundles, ownership should be explicit. I'd rather ignore a precise path than disable self-heal for the whole app.",
          keyPoints: [
            'HPA and Argo both write spec.replicas, so they fight',
            'Best fix: do not declare replicas in Git when an HPA owns it',
            'Alternative: ignoreDifferences on the path plus RespectIgnoreDifferences',
            'Same pattern applies to other controller-mutated fields',
            'Scope exceptions narrowly instead of disabling self-heal',
          ],
          code: {
            lang: 'yaml',
            source:
              'spec:\n  ignoreDifferences:\n    - group: apps\n      kind: Deployment\n      jsonPointers:\n        - /spec/replicas\n  syncPolicy:\n    syncOptions:\n      - RespectIgnoreDifferences=true',
          },
        },
        {
          id: 'gitops-drift-bootstrap-2',
          kind: 'code-fill',
          bridge: 'Good. Write the ignore rule.',
          interviewer: 'Fill in the field name that lists JSON pointers to ignore when comparing live and desired state.',
          lang: 'yaml',
          template:
            'spec:\n  ignoreDifferences:\n    - group: apps\n      kind: Deployment\n      ___:\n        - /spec/replicas',
          blanks: [['jsonPointers']],
          explanation:
            'jsonPointers lists paths to exclude from the diff. Argo CD also offers jqPathExpressions and managedFieldsManagers for more complex cases, in recent versions.',
        },
        {
          id: 'gitops-drift-bootstrap-3',
          kind: 'oneword',
          bridge: 'Now bootstrapping. Name the pattern.',
          interviewer:
            'What is the pattern called where one Argo CD Application points at a directory of other Application manifests, so a single root app brings up everything else?',
          accepted: ['app of apps', 'app-of-apps', 'app of app', 'apps of apps'],
          explanation:
            'App-of-apps uses a root Application whose source contains child Application manifests, so syncing the root creates and manages all the others. ApplicationSets are the generated alternative, and the two are often combined.',
        },
        {
          id: 'gitops-drift-bootstrap-4',
          kind: 'open',
          bridge: 'Yes. Now the disaster question.',
          interviewer:
            'The cluster is gone, region outage or a bad upgrade. How quickly can you rebuild it from Git, and what does Git not contain that you must recover separately?',
          modelAnswer:
            "The ideal flow is: create the cluster with Terraform, install Argo CD, and apply one root Application, the app-of-apps. Argo then pulls everything else, platform add-ons first via sync waves, then workloads. If the repo is well kept, that's a matter of tens of minutes, mostly waiting on node provisioning, and it doubles as a regular test. I'd actually run that rebuild periodically in a scratch cluster so I know it works, because an untested recovery is a hope, not a plan.\n\nWhat Git does not contain: **secrets' keys**. If I use Sealed Secrets, the controller's private key must be backed up outside the cluster, or every SealedSecret is undecryptable. With ESO or SOPS, I need the external store and the KMS or age key available. Also not in Git: **persistent data**, so databases and volumes need their own backups and a tested restore, perhaps with a tool like Velero for volumes. Plus cluster-external resources such as DNS records, load balancers and IAM that live in Terraform state, and the Argo CD bootstrap credentials, like the repo access token.\n\nI'd document that list as a runbook and measure the time to restore as my RTO.",
          keyPoints: [
            'Rebuild: infrastructure as code, install Argo CD, apply the root app',
            'Sync waves order platform add-ons before workloads',
            'Practice the rebuild; untested recovery is not recovery',
            'Back up the Sealed Secrets key or ensure KMS/age/secret-store access',
            'Persistent data and external resources need separate backups and IaC',
          ],
        },
      ],
      takeaway:
        'Give each mutable field exactly one owner, bootstrap with a root app, and remember Git covers desired state but not secrets keys or persistent data.',
    },

    // ───────────────────────── L. Sync debugging ─────────────────────────
    {
      id: 'gitops-sync-debug',
      title: 'Argo CD sync stuck: what you check first',
      level: 'core',
      setup:
        "It is 3 a.m. and an Argo CD app has been OutOfSync or SyncFailed for an hour. The interviewer asks you to narrate your triage.",
      steps: [
        {
          id: 'gitops-sync-debug-1',
          kind: 'open',
          interviewer:
            "An Argo CD app is stuck, either permanently OutOfSync right after a successful sync or failing with a sync error. Walk me through how you triage it, in order.",
          modelAnswer:
            "I first separate three different problems: Argo cannot produce manifests, Argo cannot apply them, or Argo applied them but keeps seeing a diff.\n\nFor the first, the app's conditions show a **ComparisonError** and the repo-server log has the Helm or Kustomize error: a bad chart value, an unreachable repo, a missing credential. A hard refresh, `argocd app get <app> --hard-refresh`, clears the manifest cache so I know I'm not looking at stale output.\n\nFor apply failures I read the sync result per resource. The usual suspects are a validating webhook rejecting the object, a CRD that isn't installed yet because ordering is wrong, RBAC on the Argo service account or AppProject restrictions, and the classic `metadata.annotations: Too long` on big CRDs, which is fixed with the `ServerSideApply=true` sync option.\n\nFor permanent OutOfSync after a clean sync, `argocd app diff <app>` shows the exact field. It's almost always a controller or admission webhook mutating the object, like defaulted fields, an injected sidecar, or an HPA owning replicas. I fix it with a narrow `ignoreDifferences` entry rather than disabling self-heal.\n\nOnly after that do I look at Argo's own health: repo-server or application-controller OOM kills and reconcile queue length in its metrics.",
          keyPoints: [
            'Separates manifest generation, apply, and permanent-diff failures',
            'ComparisonError and repo-server logs; hard refresh to clear cache',
            'Apply failures: webhooks, missing CRDs, RBAC or project limits, annotation size',
            'argocd app diff finds the mutated field; fix with narrow ignoreDifferences',
            'Checks Argo component health last',
          ],
          code: {
            lang: 'bash',
            source:
              'argocd app get payments --hard-refresh\nargocd app diff payments\nargocd app sync payments --dry-run\nkubectl -n argocd logs deploy/argocd-repo-server --tail=100',
          },
        },
        {
          id: 'gitops-sync-debug-2',
          kind: 'mcq',
          bridge: "That is the order I use too. Let me check you know the annotation error.",
          interviewer:
            'Syncing a large CRD fails with "metadata.annotations: Too long: must have at most 262144 bytes". What is the cause and the fix?',
          options: [
            {
              text: 'Client-side apply stores the whole manifest in the last-applied-configuration annotation; enable ServerSideApply=true so that annotation is not needed',
              why: 'Correct. The annotation limit is about 256 KiB, big CRDs exceed it under client-side apply, and server-side apply tracks ownership in managedFields instead.',
            },
            {
              text: 'The etcd database is full, so you must compact it',
              why: 'An etcd space problem produces a different error. This one is a per-object annotation size limit.',
            },
            {
              text: 'The Git repo file is too large, so split the CRD across several files',
              why: 'Splitting the file does not shrink the single object that Kubernetes receives.',
            },
            {
              text: 'Argo CD throttles syncs that exceed its rate limit, so wait and retry',
              why: 'Rate limiting does not produce an annotation size error.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'gitops-sync-debug-3',
          kind: 'code-fill',
          bridge: "Good. Put it in the Application.",
          interviewer: 'Fill in the sync option that switches the app to server-side apply.',
          lang: 'yaml',
          template: 'spec:\n  syncPolicy:\n    syncOptions:\n      - ___=true',
          blanks: [['ServerSideApply']],
          explanation:
            'ServerSideApply=true makes Argo use server-side apply, which avoids the last-applied annotation. It can also be set per resource with an annotation. Be aware it changes field ownership semantics, so test it on a non-critical app first.',
        },
      ],
      takeaway:
        'Triage in order: can Argo render, can Argo apply, why does it still diff. Hard refresh, app diff, and a narrow ignoreDifferences cover most 3 a.m. cases.',
    },

    // ───────────────────────── M. Deletion safety ─────────────────────────
    {
      id: 'gitops-delete-safety',
      title: 'Cascading deletes: finalizers, prune and protecting stateful resources',
      level: 'deep',
      setup:
        "A teammate deleted the root app-of-apps Application during a cleanup. The interviewer asks what could have happened and how you prevent it.",
      steps: [
        {
          id: 'gitops-delete-safety-1',
          kind: 'open',
          interviewer:
            "Someone deleted a parent Application and a namespace with a database volume in it disappeared. How can Argo CD cause that, and how do you design so one mistaken delete or prune can't take out stateful resources?",
          modelAnswer:
            "There are two paths. One is **prune**: a manifest removed from Git, or a path refactor that makes resources vanish from the render, gets pruned on the next sync. The other is the **resources finalizer** on an Application. With `resources-finalizer.argocd.argoproj.io` set, deleting the Application also deletes everything it manages, and with app-of-apps that cascades through the children. Without the finalizer, deleting the Application leaves the workloads running, which is the safer default for a root app.\n\nMy guardrails are layered. Root and platform apps don't carry the cascading finalizer. Stateful resources like PVCs and namespaces get the sync option annotation `argocd.argoproj.io/sync-options: Prune=false`, and `Delete=false` to survive an app deletion. In the ApplicationSet I set a deletion policy so removing an element doesn't remove the app. AppProjects restrict which destinations and kinds an app can touch, and RBAC limits who can delete Applications in prod.\n\nBeyond Argo, the volume's reclaim policy should be Retain and there should be tested backups, because guardrails fail. And the drill: delete a staging root app and check what survives.",
          keyPoints: [
            'Two paths: prune of resources missing from the render, and the resources finalizer cascade',
            'Root and platform apps should not carry the cascading finalizer',
            'Prune=false and Delete=false sync-option annotations on stateful resources',
            'AppProject limits and RBAC on who can delete Applications',
            'Retain reclaim policy and tested backups as the last line of defense',
          ],
          code: {
            lang: 'yaml',
            source:
              "apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: payments-data\n  annotations:\n    argocd.argoproj.io/sync-options: Prune=false,Delete=false\nspec:\n  accessModes: [ReadWriteOnce]\n  resources:\n    requests:\n      storage: 50Gi",
          },
        },
        {
          id: 'gitops-delete-safety-2',
          kind: 'oneword',
          bridge: "Right. And what do you set on the volume itself so the data survives a deleted claim?",
          interviewer: 'Which PersistentVolume reclaim policy keeps the underlying volume and data after its claim is deleted? One word.',
          accepted: ['retain'],
          explanation:
            'Retain leaves the PersistentVolume and its data in place after the claim is deleted, so an operator can recover it. Delete, the default for dynamically provisioned storage classes in many setups, removes the backing volume.',
        },
        {
          id: 'gitops-delete-safety-3',
          kind: 'code-bug',
          bridge: "Good. Here is a review for an app that is meant to keep its database safe.",
          interviewer: 'The team says the database PVC is protected from being pruned, but it was pruned during a refactor. Click the line that is wrong.',
          code: {
            lang: 'yaml',
            source:
              "apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: payments-data\n  annotations:\n    argocd.argoproj.io/sync-option: Prune=false\nspec:\n  accessModes: [ReadWriteOnce]\n  resources:\n    requests:\n      storage: 50Gi",
          },
          bugLines: [6],
          explanation:
            'The annotation key is argocd.argoproj.io/sync-options (plural). A misspelled key is silently ignored, so the PVC had no protection. Add a CI check that greps rendered manifests for the exact key on stateful kinds.',
          fixedSource:
            "apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: payments-data\n  annotations:\n    argocd.argoproj.io/sync-options: Prune=false\nspec:\n  accessModes: [ReadWriteOnce]\n  resources:\n    requests:\n      storage: 50Gi",
        },
      ],
      takeaway:
        'Cascading deletes come from prune and finalizers. Keep finalizers off root apps, protect stateful kinds with sync-option annotations, and back it with Retain and restores.',
    },
  ],
}
