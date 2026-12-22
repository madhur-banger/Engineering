import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'gitops',
  intro:
    "This guide explains how a Kubernetes cluster ends up running what Git says it should run, and shows each step working on your laptop. You will learn the GitOps model (a controller inside the cluster pulls desired state and keeps reconciling), how Argo CD turns that into Applications, sync policies, waves, hooks and ApplicationSets, how Helm and Kustomize produce the manifests those controllers apply, how a change is promoted from dev to prod as a small reviewable diff, where secrets go when the repo is readable by everyone, and how progressive delivery and deletion guardrails limit the blast radius of a bad release. The labs use helm, kustomize, git and Python only, so everything that can be run without a cluster is run. The pieces that need a live Argo CD (sync, hooks, rollouts) are explained from the official docs and labelled as not run. Versions used for the real output: Helm 3.15.4, Kustomize 5.6.0, argocd CLI 2.11.7 (installed, not exercised), Python 3.12.",
  readingMinutes: 85,
  sections: [
    {
      id: 'gitops-model',
      title: 'The GitOps model: desired state in Git, a reconciler in the cluster',
      blocks: [
        { type: 'p', text: "Before GitOps, the common way to deploy was a pipeline that ended with `kubectl apply` or `helm upgrade` against production. The pipeline needs credentials that can change production, it acts only when it runs, and the cluster can quietly diverge from what anyone reviewed. GitOps flips two things. First, the desired state of the cluster is written down as declarative files in a Git repository. Second, a controller running inside the cluster reads that repository and keeps changing the cluster until it matches. CI no longer deploys. CI builds an image and proposes a change to the repo; the controller does the rest." },
        { type: 'p', text: "The mechanism is a loop that every Kubernetes controller already uses: observe actual state, compare with desired state, act on the difference, repeat. In GitOps the desired state lives in Git instead of in a human's terminal. That one change gives you the properties people want: every change is a commit with an author and a review, rollback is `git revert`, and a manual edit in the cluster is visible as **drift** because the controller keeps comparing." },
        { type: 'terms', items: [
          { term: 'Desired state', meaning: 'What the cluster should look like, written as declarative manifests (plain YAML, a Helm chart plus values, or a Kustomize overlay) in a Git repository.' },
          { term: 'Live state', meaning: 'What the Kubernetes API server currently holds. The reconciler reads it and compares it with the rendered desired state.' },
          { term: 'Reconciliation', meaning: 'The loop that observes live state, diffs it against desired state and applies the difference. It repeats on a timer and on Git changes.' },
          { term: 'Drift', meaning: 'Live state that differs from Git without a Git change, for example someone ran kubectl edit or kubectl scale by hand.' },
          { term: 'Pull model', meaning: 'The cluster reaches out to Git with a read-only credential. Nothing outside the cluster holds credentials that can change it.' },
          { term: 'Push model', meaning: 'A CI job applies manifests to the cluster using a stored kubeconfig or token. It only acts when the job runs.' },
          { term: 'Config repo', meaning: 'A repository that holds deployment manifests, separate from application source code, so config changes and code changes have separate history and access.' },
        ] },
        { type: 'p', text: "Why pull beats push comes down to credentials and continuity. With push, the CI system holds a credential that can mutate production, so a compromised runner or a leaked secret is a cluster compromise, and the API server must be reachable from CI. With pull, the cluster calls out to Git with read-only access, and the API server can stay private. Continuity matters just as much: a push pipeline cannot notice drift between runs, a pull controller notices within minutes. The costs are real. You operate one more system, a deploy becomes eventually consistent instead of a synchronous command, and secrets need their own answer because you must not commit them (section 9)." },
        { type: 'code', lang: 'text', caption: 'The whole model in one picture. Notice that the only arrow that crosses into the cluster starts inside the cluster: CI never touches it.', source: r`  developer ──PR──> app repo ──CI──> image registry
                         │
                         └─CI opens PR──> config repo (Git)  <───── read-only pull ──┐
                                              │ review + merge                      │
                                              ▼                                     │
                                       desired state                      ┌─────────┴────────┐
                                                                          │  CLUSTER         │
                                                                          │  reconciler      │
                                                                          │  (Argo CD/Flux)  │
                                                                          │  render → diff   │
                                                                          │  → apply → loop  │
                                                                          └──────────────────┘` },
        { type: 'p', text: "The loop is small enough to write down. The script below is a toy agent: a dictionary stands in for the repo, another for the cluster, and `reconcile` is the whole job of Argo CD or Flux with the rendering step removed. It has the same two switches Argo calls `prune` (delete what Git no longer declares) and `selfHeal` (overwrite changes that did not come from Git). Read it once, because every later section is a refinement of this loop." },
        { type: 'code', lang: 'python', caption: 'reconcile.py, a toy GitOps agent. Four things to notice: create, overwrite, prune, and the prune-off branch that only reports.', source: r`import copy

repo = {"deploy/payments": {"replicas": 3, "image": "payments:1.4.2"},
        "cm/payments-config": {"featureX": "off"}}
cluster = copy.deepcopy(repo)

def reconcile(prune=True, self_heal=True, label=""):
    actions = []
    for name, want in repo.items():
        have = cluster.get(name)
        if have is None:
            cluster[name] = copy.deepcopy(want); actions.append(f"create {name}")
        elif have != want:
            if self_heal:
                cluster[name] = copy.deepcopy(want); actions.append(f"apply {name}: {have} -> {want}")
            else:
                actions.append(f"OutOfSync {name}: {have} != {want}")
    for name in list(cluster):
        if name not in repo:
            if prune:
                del cluster[name]; actions.append(f"prune {name}")
            else:
                actions.append(f"OutOfSync {name}: not in Git (prune off)")
    print(f"[{label}] " + ("; ".join(actions) if actions else "in sync"))

reconcile(label="tick 1")
cluster["deploy/payments"]["replicas"] = 9          # kubectl scale during an incident
reconcile(label="tick 2 after kubectl scale")
repo["deploy/payments"]["image"] = "payments:1.4.3"  # a merged PR
reconcile(label="tick 3 after PR merge")
del repo["cm/payments-config"]                       # manifest deleted from Git
reconcile(prune=False, label="tick 4 prune off")
reconcile(prune=True, label="tick 5 prune on")` },
        { type: 'code', lang: 'text', caption: 'Real output of python3 -I reconcile.py (Python 3.12). Tick 2 is drift being corrected, tick 3 is a normal deploy, tick 4 is an orphan that stays because prune is off.', source: r`[tick 1] in sync
[tick 2 after kubectl scale] apply deploy/payments: {'replicas': 9, 'image': 'payments:1.4.2'} -> {'replicas': 3, 'image': 'payments:1.4.2'}
[tick 3 after PR merge] apply deploy/payments: {'replicas': 3, 'image': 'payments:1.4.2'} -> {'replicas': 3, 'image': 'payments:1.4.3'}
[tick 4 prune off] OutOfSync cm/payments-config: not in Git (prune off)
[tick 5 prune on] prune cm/payments-config` },
        { type: 'p', text: "The emergency case is where theory meets a 3 a.m. incident. Suppose the manual `kubectl scale` in tick 2 was the fix. Self-heal reverts it a few minutes later and the outage returns. The answer is not to turn self-heal off for everything. First choice: the emergency goes through Git too, a revert or hotfix PR with a fast-track approval, which is usually a minute or two and leaves an audit trail. Second choice: an explicit, temporary break-glass, where on-call pauses auto-sync on that one application, makes the manual fix, and must follow up with a commit. Alert when an app stays paused or out of sync for too long, and track how often break-glass is used. If it is frequent, the PR path is too slow and that is the thing to fix." },
        { type: 'code', lang: 'yaml', caption: 'The Flux flavour of the same idea. interval is how often it reconciles; prune: true is the equivalent of prune in the toy agent. Not applied to a cluster in this guide.', source: r`apiVersion: source.toolkit.fluxcd.io/v1
kind: GitRepository
metadata:
  name: config
  namespace: flux-system
spec:
  interval: 1m
  url: https://github.com/acme/config.git
  ref:
    branch: main
---
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: payments-prod
  namespace: flux-system
spec:
  interval: 5m
  path: ./apps/payments/overlays/prod
  prune: true
  sourceRef:
    kind: GitRepository
    name: config` },
        { type: 'callout', tone: 'note', title: 'Scope of this guide', text: "This guide teaches the Argo CD flavour of GitOps with Helm and Kustomize as the rendering layer. It does not cover Flux in depth, multi-tenant AppProject design, Argo CD SSO and RBAC, or cluster provisioning. The sources list at the end points to the official docs for each. Everything runnable here needs no cluster; anything that needs a live Argo CD is marked as not run." },
      ],
    },
    {
      id: 'argo-apps-sync',
      title: 'Argo CD Applications, sync policy, prune, self-heal and drift',
      blocks: [
        { type: 'p', text: "An Argo CD **Application** is a custom resource that links a source to a destination. The source is a Git repo, a revision and a path (or a Helm chart). The destination is a cluster and a namespace. Argo CD's repo server renders the source into manifests, the application controller compares them with live state, and the Application reports two independent statuses. **Sync status** says whether live matches Git (Synced or OutOfSync). **Health status** says whether the resources work (Healthy, Progressing, Degraded, Missing). An app can be Synced and Degraded: Git was applied faithfully and the pods crash." },
        { type: 'p', text: "Three knobs under `syncPolicy.automated` decide how much Argo does on its own. Without `automated`, Argo only reports OutOfSync and a human clicks Sync. **prune** deletes live resources that are no longer in the rendered manifests; without it a deleted manifest leaves an orphan running. **selfHeal** reapplies Git when live state changes without a Git change. The Argo CD docs add three details worth knowing: an automated sync only runs when the app is OutOfSync, it makes one attempt per unique combination of commit SHA and parameters (and does not retry a failed attempt for the same commit), and self-heal retries after a timeout that defaults to 5 seconds. The automatic check interval is the `timeout.reconciliation` value in `argocd-cm`, which defaults to 120 seconds plus up to 60 seconds of jitter, so a merge shows up in at most about three minutes unless a webhook triggers a refresh sooner." },
        { type: 'table', caption: 'The three automated-sync switches and what each one protects against.', head: ['Switch', 'What it does', 'If it is off', 'My default'], rows: [
          ['automated', 'Applies Git changes when the app is OutOfSync', 'A human must click Sync after every merge', 'On everywhere; gate risk at the PR'],
          ['prune', 'Deletes resources that disappeared from Git', 'Orphans accumulate; app shows OutOfSync and pending prune', 'On, with Prune=false on stateful kinds'],
          ['selfHeal', 'Reverts live changes that did not come from Git', 'Manual edits persist silently until the next Git change touches them', 'On; scope exceptions with ignoreDifferences'],
        ] },
        { type: 'p', text: "In dev I turn all three on, because fast feedback and zero drift are worth more than caution. In prod I also turn them on for most apps, because prune and self-heal are the point of GitOps, but I put the safety in the PR: protected branch, required reviewers, CODEOWNERS on the prod directory. For a risky stateful app I might leave auto-sync off so a human watches the rollout. Disabling the controller globally to avoid one bad merge trades a rare failure for a permanent loss of drift protection." },
        { type: 'code', lang: 'yaml', caption: 'A complete Application. source says where the manifests are, destination says where they go, syncPolicy turns on the three behaviours. CreateNamespace=true avoids a separate Namespace manifest for simple apps.', source: r`apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: payments
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/acme/config.git
    targetRevision: main
    path: apps/payments/overlays/dev
  destination:
    server: https://kubernetes.default.svc
    namespace: payments
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true` },
        { type: 'code', lang: 'yaml', caption: 'The same Application with a Helm source and a Kustomize source. Under Argo CD the Helm source is rendered like helm template with these value files; the Kustomize source applies an image override without editing the overlay. Not applied to a cluster here.', source: r`# Helm source
  source:
    repoURL: https://github.com/acme/config.git
    targetRevision: main
    path: charts/payments
    helm:
      valueFiles:
        - values/base.yaml
        - values/prod.yaml
      parameters:
        - name: image.tag
          value: 1.4.3

# Kustomize source
  source:
    repoURL: https://github.com/acme/config.git
    targetRevision: main
    path: apps/payments/overlays/prod
    kustomize:
      images:
        - ghcr.io/acme/payments:1.4.3` },
        { type: 'p', text: "Self-heal has one famous failure mode: two controllers own the same field. The HorizontalPodAutoscaler writes `spec.replicas` on a Deployment to follow load, and Git says `replicas: 3`. Argo sees live differ from desired, self-heal writes 3, the HPA writes 7 again, and they fight. During a traffic spike the app can be scaled down by the very tool that is supposed to keep it correct. There are two fixes and I prefer the first. Remove `replicas` from the manifest in every environment that has an HPA, so Git has no opinion (in Kustomize, a JSON patch that removes the field, shown in Lab 2). Or tell Argo to ignore that path with `ignoreDifferences`, and add the `RespectIgnoreDifferences=true` sync option so a sync triggered by some other change does not overwrite the field either. The Argo docs note that this option only matters when the resource already exists in the cluster." },
        { type: 'code', lang: 'yaml', caption: 'Narrow exception instead of disabling self-heal: ignore one JSON pointer on one kind. The same pattern fits any field another controller legitimately mutates.', source: r`spec:
  ignoreDifferences:
    - group: apps
      kind: Deployment
      jsonPointers:
        - /spec/replicas
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - RespectIgnoreDifferences=true` },
        { type: 'code', lang: 'bash', caption: 'The four commands for a stuck or drifting app. Needs a live Argo CD and was not run in this guide, so the shapes below are described, not pasted. app diff prints a unified diff of live vs desired; a hard refresh drops the cached render.', source: r`argocd app get payments --hard-refresh
argocd app diff payments
argocd app sync payments --dry-run
kubectl -n argocd logs deploy/argocd-repo-server --tail=100` },
      ],
    },
    {
      id: 'helm-basics',
      title: 'Helm: chart anatomy, values layering and rendering',
      blocks: [
        { type: 'p', text: "Helm is a package manager and a template engine. A **chart** is a directory: `Chart.yaml` holds metadata and dependencies, `values.yaml` holds defaults, `templates/` holds Kubernetes manifests written as Go templates, and `templates/_helpers.tpl` holds named snippets reused across them. Optional extras are a `charts/` directory for subcharts and a `values.schema.json` that validates input. Rendering a chart means feeding the merged values and release metadata into the templates and getting plain YAML out. Helm can also install that YAML and track it as a **release** with history and rollback, but under Argo CD only the rendering part is used, because the Argo CD docs say Helm is only used to inflate charts with `helm template` and the application lifecycle is handled by Argo." },
        { type: 'p', text: "Values come from layers, lowest to highest precedence: the chart's own `values.yaml`, then each `-f` file in the order given (later files win), then `--set` flags. Maps merge key by key. **Lists are replaced whole**, which is the surprise that bites teams: an environment file that supplies one entry of a list removes all the other default entries. My habit is a small values file per environment in Git and no `--set` in anything automated, so the repo shows exactly what is deployed. Add a `values.schema.json` so a typo like `replicaCount: three` fails at lint time, not after rendering." },
        { type: 'code', lang: 'bash', caption: 'The chart used in Lab 1. Chart.yaml is metadata, values.yaml are the defaults the layers override, values.schema.json is the guard rail.', source: r`payments/
├── Chart.yaml
├── values.yaml
├── values.schema.json
└── templates/
    ├── _helpers.tpl
    ├── configmap.yaml
    └── deployment.yaml` },
        { type: 'code', lang: 'yaml', caption: 'templates/deployment.yaml (excerpt). Three things to notice: include with nindent for the shared labels, quote on the port so it renders as a string, and toYaml for the whole env list.', source: r`spec:
  replicas: {{ .Values.replicaCount }}
  template:
    metadata:
      labels:
        {{- include "payments.labels" . | nindent 8 }}
    spec:
      containers:
        - name: app
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          env:
            - name: PORT
              value: {{ .Values.port | quote }}
            {{- toYaml .Values.env | nindent 12 }}` },
        { type: 'p', text: "`helm template` is the most useful command in this section. It renders client side, contacts no cluster and creates no release, which makes it the right tool for CI checks and the same step Argo CD performs for a Helm source. `helm lint` checks structure and, with a schema, values. For a pipeline that does use Helm releases directly, `helm upgrade --install --atomic --wait` is one idempotent call that installs if missing, waits for readiness and rolls back on failure. As of Helm 3.15 the flag is `--atomic`; the chains behind this guide note that Helm 4 renames it, so check your version before copying a pipeline." },
        { type: 'code', lang: 'bash', caption: 'Layering demo: the chart default is 2 replicas, base.yaml says 2, prod.yaml says 6 and overrides the env list, --set overrides the image tag. Real command; the output follows.', source: r`helm lint payments -f values/prod.yaml
helm template payments payments -f values/base.yaml -f values/prod.yaml --set image.tag=1.4.3` },
        { type: 'code', lang: 'text', caption: 'Real output (Helm 3.15.4), complete. replicas is 6 from prod.yaml, the tag is 1.4.3 from --set, and the env list contains only LOG_LEVEL: the REGION entry from values.yaml is gone because lists are replaced, not merged.', source: r`==> Linting payments
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
---
# Source: payments/templates/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: payments-config
  labels:
    app.kubernetes.io/name: payments
    app.kubernetes.io/instance: payments
data:
  featureX: "off"
---
# Source: payments/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
  labels:
    app.kubernetes.io/name: payments
    app.kubernetes.io/instance: payments
spec:
  replicas: 6
  selector:
    matchLabels:
      app.kubernetes.io/instance: payments
  template:
    metadata:
      labels:
        app.kubernetes.io/name: payments
        app.kubernetes.io/instance: payments
      annotations:
        checksum/config: 8a5908511a010885de16e34dcfc2519570bbd4f508f3d335df91678f8f05a4f2
    spec:
      containers:
        - name: app
          image: "ghcr.io/acme/payments:1.4.3"
          env:
            - name: PORT
              value: "8080"
            - name: LOG_LEVEL
              value: warn` },
        { type: 'callout', tone: 'warning', title: 'Lists replace, maps merge', text: "If a chart default lists three environment variables and your prod file lists one, prod gets one. Either repeat the whole list in the override, or design the chart to take a map (env: {LOG_LEVEL: warn}) and render it with a loop, because maps merge per key. Check with helm template before trusting a values override." },
      ],
    },
    {
      id: 'helm-pitfalls',
      title: 'Helm pitfalls: quoting, determinism, lookup and config rollouts',
      blocks: [
        { type: 'p', text: "Helm templates are text templating over YAML, not structured data. Whitespace and indentation are your problem, which is why `nindent`, `toYaml` and `with` blocks are everywhere, and why mistakes surface as invalid or wrongly typed YAML after rendering. Every feature a team wants becomes another values flag wrapped in an `if`, until the chart is an untyped programming language with a huge values surface that nobody dares touch. The mitigation is boring and effective: keep one well-tested shared chart rather than many forks, delete flags nobody uses, add a values schema, and put `helm template` output under a CI diff so every change shows its rendered effect." },
        { type: 'p', text: "Three pitfalls come up repeatedly. **Types.** With `port: 8080` in values, `value: {{ .Values.port }}` renders `value: 8080`, which YAML parses as an integer, but a container env value must be a string and the API server rejects it. Pipe through `quote`. The same goes for booleans and version-like numbers such as `1.20`. **Config rollouts.** Editing a ConfigMap does not restart pods that consume it. Hash the rendered ConfigMap into a pod-template annotation (`checksum/config`) and a config change becomes a pod-spec change, which triggers a rolling update. **Determinism.** Under Argo CD the chart is rendered like `helm template`, with no cluster access during rendering, so `lookup` returns empty, and `randAlphaNum` or `now` produce a different result on every render. Argo compares each render to live state and sees a diff every time: permanent OutOfSync, or with auto-sync a password rotated on every refresh." },
        { type: 'code', lang: 'bash', caption: 'Show the type problem without a cluster: render with the quote removed and ask Python what type each env value has.', source: r`sed -i '' 's/{{ .Values.port | quote }}/{{ .Values.port }}/' payments/templates/deployment.yaml
helm template payments payments > bad.yaml
python3 -I - <<'EOF'
import yaml
for d in yaml.safe_load_all(open("bad.yaml")):
    if d and d["kind"] == "Deployment":
        for e in d["spec"]["template"]["spec"]["containers"][0]["env"]:
            print(e["name"], type(e["value"]).__name__)
EOF` },
        { type: 'code', lang: 'text', caption: 'Real output. PORT is an int, so the API server would reject this Deployment (kubectl apply --dry-run=server against a real cluster is the check that shows the message; not run here).', source: r`PORT int
LOG_LEVEL str
REGION str` },
        { type: 'code', lang: 'bash', caption: 'Config checksum: change one config value and the pod-template annotation changes, so the Deployment rolls. Then the determinism test that CI should run: render twice and diff.', source: r`helm template payments payments | grep checksum
helm template payments payments --set config.featureX=on | grep checksum

# add a template that generates a random password, then render twice
helm template payments payments > r1.yaml; helm template payments payments > r2.yaml
diff r1.yaml r2.yaml && echo same` },
        { type: 'code', lang: 'text', caption: 'Real output. The two checksums differ, which is what triggers the rolling update. The diff shows a different password on each render, so the diff step exits non-zero and the chart fails the gate.', source: r`        checksum/config: 8a5908511a010885de16e34dcfc2519570bbd4f508f3d335df91678f8f05a4f2
        checksum/config: 0a1887cc0c7b9d3c5664dd914d6a5195807e7f32f235c19f0fd54f88a032f380

8c8
<   password: "9MSC40rugOCq"
---
>   password: "dRQPQdBhS9mS"` },
        { type: 'p', text: "The fix for secrets generated in templates is to take generation out of the chart: let External Secrets Operator, Sealed Secrets or the owning system (a managed database) create the credential, and have the chart reference the Secret by name (section 9). If you truly must generate something once, use a Job that creates it only if absent. Helm is excellent as a packaging format for distributing software and a poor place for heavy per-environment logic. For third-party software I use the vendor chart, pinned to a version, with a small values override. For my own services where environments differ by small deltas, I prefer Kustomize overlays over conditionals, which is the next section." },
        { type: 'callout', tone: 'practice', title: 'Practice: Argo CD renders Helm, it does not install it', text: "The Argo CD Helm user guide says Helm is only used to inflate charts with helm template, and the lifecycle of the application is handled by Argo CD instead of Helm. Practical consequences: helm ls shows nothing for apps deployed by Argo, there is no Helm release history to roll back, and lookup sees an empty cluster. Roll back through Git (git revert), not helm rollback. Source: Argo CD stable docs, Helm user guide." },
      ],
    },
    {
      id: 'kustomize',
      title: 'Kustomize: bases, overlays, images and patches',
      blocks: [
        { type: 'p', text: "Kustomize works on plain, valid YAML with no templating. A **base** is a directory of ordinary manifests plus a `kustomization.yaml` that lists them. An **overlay** is another directory whose `kustomization.yaml` lists the base under `resources` and layers changes on top: a namespace, a name prefix, new image tags through the `images` field, generated ConfigMaps, and **patches**. Paths are relative to the kustomization file that contains them, which is the single most common source of build errors. Because every file is valid Kubernetes YAML, you can read, diff and lint them without running anything, and `kustomize build` is a pure function from directory to manifests." },
        { type: 'p', text: "Patches come in two flavours and the difference matters. A **strategic merge patch** is a partial manifest merged with Kubernetes-aware rules: lists of containers merge by `name`, so a patch that names only the `app` container leaves the `sidecar` alone. A **JSON 6902 patch** is an explicit list of `add`, `replace` and `remove` operations on paths, which is the tool when you need to touch one list item or delete a field. Both go under the `patches` field with a `target` selector. The trap is using a JSON patch to `replace` an entire list: anything you leave out of the new list is deleted. For tag-only changes skip patches entirely and use the `images` transformer, which rewrites the tag of a named image without touching the base." },
        { type: 'p', text: "Choose Kustomize when you own the manifests and environments differ by small deltas: replica counts, resource limits, an image tag, an ingress host. Everything stays diffable, there is no hidden logic and a reviewer sees the delta, not a template. Choose Helm when you distribute software to others or need real parameterisation and dependencies. They combine: Kustomize can inflate a Helm chart with `helmCharts` (behind the `--enable-helm` flag, shown in Lab 2), and Argo CD can render either. The weakness of Kustomize is heavy conditional logic, where a chart is easier." },
        { type: 'code', lang: 'text', caption: 'The repo layout used in Labs 2 and 3. A directory per environment on one branch, so promotion is a small diff in one file.', source: r`config/apps/payments/
├── base/
│   ├── deployment.yaml      # app + sidecar containers
│   ├── service.yaml
│   └── kustomization.yaml
└── overlays/
    ├── dev/kustomization.yaml
    ├── staging/kustomization.yaml
    └── prod/
        ├── kustomization.yaml
        └── replicas-patch.yaml` },
        { type: 'code', lang: 'yaml', caption: 'overlays/prod/kustomization.yaml. The images block pins the tag, the first patch is a strategic merge (names only the app container), the second is a JSON 6902 patch that changes one list item.', source: r`apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: payments-prod
resources:
  - ../../base
images:
  - name: ghcr.io/acme/payments
    newTag: 1.4.2
patches:
  - path: replicas-patch.yaml
  - target:
      kind: Service
      name: payments
    patch: |-
      - op: replace
        path: /spec/ports/0/port
        value: 8443` },
        { type: 'code', lang: 'text', caption: 'Real output of kustomize build overlays/prod (Kustomize 5.6.0). Kustomize sorts keys and puts Services before Deployments; the namespace, tag, replicas, port and memory limit all come from the overlay.', source: r`apiVersion: v1
kind: Service
metadata:
  name: payments
  namespace: payments-prod
spec:
  ports:
  - port: 8443
    targetPort: 8080
  selector:
    app: payments
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
  namespace: payments-prod
spec:
  replicas: 6
  selector:
    matchLabels:
      app: payments
  template:
    metadata:
      labels:
        app: payments
    spec:
      containers:
      - image: ghcr.io/acme/payments:1.4.2
        name: app
        ports:
        - containerPort: 8080
        resources:
          limits:
            memory: 512Mi
      - image: ghcr.io/acme/log-shipper:2.1.0
        name: sidecar` },
        { type: 'code', lang: 'bash', caption: 'Diff two environments by rendering both and comparing. This is the review habit that replaces reading three copies of YAML.', source: r`kustomize build overlays/dev  > /tmp/dev.yaml
kustomize build overlays/prod > /tmp/prod.yaml
diff /tmp/dev.yaml /tmp/prod.yaml` },
        { type: 'code', lang: 'text', caption: 'Real output (Kustomize 5.6.0). Every difference between dev and prod is visible in 20 lines: namespace, port, replicas, tag and the memory limit that only the app container received. The sidecar was untouched by the strategic merge.', source: r`5c5
<   namespace: payments-dev
---
>   namespace: payments-prod
8c8
<   - port: 80
---
>   - port: 8443
17c17
<   namespace: payments-dev
---
>   namespace: payments-prod
19c19
<   replicas: 2
---
>   replicas: 6
29c29
<       - image: ghcr.io/acme/payments:1.4.3
---
>       - image: ghcr.io/acme/payments:1.4.2
32a33,35
>         resources:
>           limits:
>             memory: 512Mi` },
        { type: 'callout', tone: 'warning', title: 'A JSON patch that replaces a list drops what you omit', text: "Replacing /spec/template/spec/containers with a one-element list containing only the app container removes the sidecar. In a test render of exactly that patch the output contained only the app container with the new image. Use a strategic merge patch or the images transformer when you only mean to change one container." },
      ],
    },
    {
      id: 'waves-hooks-health',
      title: 'Sync waves, hooks and health: ordering a release',
      blocks: [
        { type: 'p', text: "By default Argo CD applies the manifests of a sync roughly together. That is wrong when a database migration must finish before the new Deployment rolls out, or a CRD must exist before a resource of that kind. Two mechanisms order things. **Sync waves** attach an integer to each resource through the `argocd.argoproj.io/sync-wave` annotation. Argo applies lower waves first and waits for each wave to be healthy before starting the next. The default is wave 0 and negative waves are allowed, so a ConfigMap in wave -1 exists before the Deployment in wave 1. **Hooks** attach resources to phases of the sync: PreSync (before manifests apply), Sync, PostSync (after everything is Healthy), SyncFail (when the sync fails), plus PreDelete and PostDelete for app deletion (PostDelete since v2.10)." },
        { type: 'p', text: "The Argo CD docs give the full ordering when waves and hooks are combined: first the phase, then the wave (lower first), then the kind (namespaces first, then other Kubernetes resources, then custom resources), then the name. A PreSync migration Job that fails stops the sync before any new manifest is applied, so the old version keeps serving, which is the behaviour you want. Two traps follow. A PreSync hook cannot rely on a ConfigMap or Secret shipped in the same sync unless that resource is itself a hook in an earlier wave, because hooks run in a phase before the main sync. And the migration must be backwards compatible with the old application version, because old pods keep running while it executes. Hooks give ordering, not zero-downtime schema changes." },
        { type: 'p', text: "How does Argo decide a wave is done? Through **health assessment**: built-in checks for Deployments, StatefulSets, Jobs and other core kinds (a Deployment is healthy when its updated replicas are available). A custom resource from an operator has no built-in check. If it never reports a condition Argo understands, the wave stays Progressing and the sync hangs; if Argo treats it as healthy immediately, the next wave starts too early. The fix is a custom health check in `argocd-cm`: a small Lua script keyed by group and kind that reads `obj.status` and returns a status and message. Before adding one, rule out a genuinely unhealthy operator, because a check that hides a crash-looping controller moves the failure to later." },
        { type: 'code', lang: 'yaml', caption: 'Waves on ordinary resources: the ConfigMap in wave -1 is applied and healthy before the Deployment in wave 1 starts. The values are strings in YAML because annotation values must be strings.', source: r`apiVersion: v1
kind: ConfigMap
metadata:
  name: payments-config
  annotations:
    argocd.argoproj.io/sync-wave: "-1"
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
  annotations:
    argocd.argoproj.io/sync-wave: "1"` },
        { type: 'code', lang: 'yaml', caption: 'A PreSync migration hook. hook-delete-policy HookSucceeded deletes the Job after success so the next sync can recreate it with the same name; backoffLimit 0 makes a failed migration fail the sync immediately.', source: r`apiVersion: batch/v1
kind: Job
metadata:
  name: db-migrate
  annotations:
    argocd.argoproj.io/hook: PreSync
    argocd.argoproj.io/hook-delete-policy: HookSucceeded
spec:
  backoffLimit: 0
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: ghcr.io/acme/payments:1.4.2
          command: ["alembic", "upgrade", "head"]` },
        { type: 'code', lang: 'yaml', caption: 'Custom health check for a hypothetical Widget resource, in the argocd-cm ConfigMap under resource.customizations.health.<group>_<kind>. The Lua returns Healthy only when status.phase is Ready.', source: r`apiVersion: v1
kind: ConfigMap
metadata:
  name: argocd-cm
  namespace: argocd
data:
  resource.customizations.health.example.com_Widget: |
    hs = {}
    if obj.status ~= nil and obj.status.phase == "Ready" then
      hs.status = "Healthy"
      hs.message = "Widget is ready"
    else
      hs.status = "Progressing"
      hs.message = "Waiting for Widget"
    end
    return hs` },
        { type: 'p', text: "You can check your understanding of the ordering rule without a cluster. The script below encodes the documented precedence (phase, wave, kind, name) and sorts a typical release. It is a model of the documented rule, not Argo's code, so treat it as a way to reason about your own manifests, then confirm in the Argo UI." },
        { type: 'code', lang: 'python', caption: 'waves.py, a model of the documented ordering. The kind order is abbreviated to the kinds in the example.', source: r`PHASES = ["PreSync", "Sync", "PostSync"]
KIND_ORDER = ["Namespace", "ServiceAccount", "ConfigMap", "Secret", "Service", "Deployment", "Rollout"]
res = [
    ("Deployment", "payments", "Sync", 1),
    ("Job", "db-migrate", "PreSync", 0),
    ("ConfigMap", "payments-config", "Sync", -1),
    ("Namespace", "payments", "Sync", -1),
    ("Service", "payments", "Sync", 0),
    ("Job", "smoke-test", "PostSync", 0),
]
def key(r):
    kind, name, phase, wave = r
    k = KIND_ORDER.index(kind) if kind in KIND_ORDER else len(KIND_ORDER)
    return (PHASES.index(phase), wave, k, name)
for kind, name, phase, wave in sorted(res, key=key):
    print(f"{phase:8} wave {wave:2}  {kind}/{name}")` },
        { type: 'code', lang: 'text', caption: 'Real output of python3 -I waves.py. The migration runs first, then the namespace and config, then the service and the Deployment, then the smoke test after everything is healthy.', source: r`PreSync  wave  0  Job/db-migrate
Sync     wave -1  Namespace/payments
Sync     wave -1  ConfigMap/payments-config
Sync     wave  0  Service/payments
Sync     wave  1  Deployment/payments
PostSync wave  0  Job/smoke-test` },
        { type: 'callout', tone: 'practice', title: 'Practice: what the Argo CD docs say about waves and hooks', text: "The Argo CD sync-waves page states that hooks and resources default to wave 0, that waves can be negative, that Argo waits for a wave to be healthy before starting the next, and that the combined order is phase, wave, kind, name. It also lists HookSucceeded, HookFailed and BeforeHookCreation as the hook delete policies. Source: Argo CD stable docs, user guide, sync phases and waves; the Lua health example follows the operator manual health page." },
      ],
    },
    {
      id: 'applicationsets',
      title: 'ApplicationSets: environments and clusters as data',
      blocks: [
        { type: 'p', text: "With 30 services across dev, staging and prod and several clusters, writing one Application per combination is hundreds of near-identical files. An **ApplicationSet** is a controller and custom resource that generates Applications from a **template** plus one or more **generators**. Adding an environment or a cluster becomes adding data, not copying YAML. The generators I reach for are: **list**, a literal set of elements for a small fixed number of environments; **cluster**, one Application per cluster registered in Argo CD, filterable by label; **git directory** (and git file), one Application per directory or config file in a repo, so a developer adds a folder under `apps/` and gets an app with no platform ticket; and **matrix** or **merge** to combine generators, for example every service directory crossed with every prod cluster. A pull-request generator exists for preview environments." },
        { type: 'p', text: "Every key in a generator element becomes a template parameter, substituted with double braces such as `{{env}}`. The generated Application's name must be unique, so it must contain a parameter. A fixed name makes all generated Applications want the same name and they collide. The blast radius is the other thing to respect: a mistake in the template changes every generated app at once, so review an ApplicationSet like production code and try changes on a dev set first. Deletion needs care too. By default, when the controller deletes an Application, the Application's child resources are deleted with it; the Argo docs describe `preserveResourcesOnDeletion: true` in the ApplicationSet `syncPolicy` to keep them, and `applicationsSync: create-only` (or `create-update`, `create-delete`) to stop the controller from modifying or deleting generated Applications." },
        { type: 'code', lang: 'yaml', caption: 'One ApplicationSet, three environments, one Application each. The name uses {{env}} so the three names differ. preserveResourcesOnDeletion keeps workloads if the set or an element is removed.', source: r`apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: payments
  namespace: argocd
spec:
  generators:
    - list:
        elements:
          - env: dev
          - env: staging
          - env: prod
  syncPolicy:
    preserveResourcesOnDeletion: true
  template:
    metadata:
      name: 'payments-{{env}}'
    spec:
      project: default
      source:
        repoURL: https://github.com/acme/config.git
        targetRevision: main
        path: 'apps/payments/overlays/{{env}}'
      destination:
        server: https://kubernetes.default.svc
        namespace: 'payments-{{env}}'
      syncPolicy:
        automated:
          prune: true
          selfHeal: true` },
        { type: 'code', lang: 'yaml', caption: 'The git directory generator: one Application per directory under apps/. A developer merges a new folder and the app appears. path.basename is the directory name, so the template can build both the name and the path.', source: r`spec:
  generators:
    - git:
        repoURL: https://github.com/acme/config.git
        revision: main
        directories:
          - path: apps/*
  template:
    metadata:
      name: '{{path.basename}}-prod'
    spec:
      project: default
      source:
        repoURL: https://github.com/acme/config.git
        targetRevision: main
        path: '{{path}}/overlays/prod'
      destination:
        server: https://kubernetes.default.svc
        namespace: '{{path.basename}}'` },
        { type: 'code', lang: 'yaml', caption: 'The cluster generator: one Application per registered cluster labelled env=prod. New clusters appear as apps the moment they are registered with that label.', source: r`spec:
  generators:
    - clusters:
        selector:
          matchLabels:
            env: prod
  template:
    metadata:
      name: 'payments-{{name}}'
    spec:
      destination:
        server: '{{server}}'
        namespace: payments` },
        { type: 'p', text: "The name collision is easy to check without a cluster, because template substitution is just string replacement over the generator elements. The script below expands a template name against the three environments and reports duplicates." },
        { type: 'code', lang: 'python', caption: 'appset.py, expand a template name against the list elements and report collisions.', source: r`import re, sys
template_name = sys.argv[1]
elements = [{"env": "dev"}, {"env": "staging"}, {"env": "prod"}]
names = [re.sub(r"\{\{(\w+)\}\}", lambda m: e[m.group(1)], template_name) for e in elements]
print(names)
dupes = {n for n in names if names.count(n) > 1}
print("collision:", sorted(dupes) if dupes else "none")` },
        { type: 'code', lang: 'text', caption: 'Real output of python3 -I appset.py payments, then python3 -I appset.py "payments-{{env}}". The fixed name collides three ways; the parameterised name yields three distinct Applications.', source: r`['payments', 'payments', 'payments']
collision: ['payments']
['payments-dev', 'payments-staging', 'payments-prod']
collision: none` },
        { type: 'callout', tone: 'practice', title: 'Practice: controlling what the ApplicationSet controller may do', text: "The Argo CD ApplicationSet docs on controlling resource modification describe applicationsSync policies (create-only, create-update, create-delete, sync) and preserveResourcesOnDeletion. They also warn that to stop Applications being deleted when the ApplicationSet itself is deleted you must set the resources-finalizer on the ApplicationSet and use background cascading deletion; with foreground deletion there is no guarantee. Source: Argo CD stable docs, ApplicationSet, controlling resource modification." },
      ],
    },
    {
      id: 'repo-promotion',
      title: 'Config repo layout and promotion: build once, promote the same artifact',
      blocks: [
        { type: 'p', text: "Where do manifests live, and how does a merged commit become a running pod in prod? I use a **separate config repo** for deployment manifests, because a replica-count change should not trigger an application build, application commits should not be mixed into deployment history, access can differ (developers open PRs, only a release group approves prod paths), and CI that commits back to the app repo risks triggering itself. The flow: a merge to the app repo runs CI, which tests, builds an image **once**, tags it with the commit SHA, pushes it, and opens a PR to the config repo that bumps the tag in the dev overlay. Argo syncs dev when that PR merges, and the dev PR can auto-merge." },
        { type: 'p', text: "Promotion to staging and prod is then another PR that copies the same tag into the next overlay. That PR is the promotion, and the prod one carries the approval: CODEOWNERS, branch protection and any checks you want, such as staging health. I prefer a **directory per environment** on one branch over a long-lived branch per environment. Branches diverge, promotion becomes a merge between branches carrying unrelated differences, and environment-specific changes get lost or promoted by accident. With directories a promotion is a small readable diff of one tag in one file, and anyone can compare environments with a single `diff`." },
        { type: 'p', text: "The failure this design prevents is staging passing and a different image reaching prod. It happens with mutable tags (a pipeline deploys `latest` or a branch-named tag), with per-environment rebuilds, or with a registry tag overwritten later. The cure is to build once and promote the same artifact: tag by commit SHA, better still pin by **digest** (`image@sha256:...`), which cannot be repointed, and turn on immutable tags in the registry as a second layer. Add a gate in the promotion PR that proves prod's image equals the one staging runs, so the guarantee is checked, not assumed. At the cluster, an admission policy (Kyverno or similar) can require digests or signatures so a hand-edited manifest cannot run an unreviewed image." },
        { type: 'code', lang: 'bash', caption: 'The CI step that proposes the tag bump. kustomize edit set image changes one line in the dev overlay; the PR is opened with the gh CLI. This is the shape of the step, shown for reading and not run against a real remote.', source: r`git clone https://x-access-token:$CONFIG_REPO_TOKEN@github.com/acme/config.git
cd config
git switch -c bump/payments-$GITHUB_SHA
cd apps/payments/overlays/dev
kustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:$GITHUB_SHA
cd -
git commit -am "payments: deploy $GITHUB_SHA to dev"
git push -u origin HEAD
gh pr create --fill --base main` },
        { type: 'code', lang: 'bash', caption: 'The promotion gate used in Lab 3: render staging and prod, extract the payments image, fail when they differ. Copy it into the config repo root and run it in the promotion PR check.', source: r`#!/usr/bin/env bash
set -euo pipefail
img() { kustomize build "apps/payments/overlays/$1" | awk '/image: ghcr.io\/acme\/payments/ {print $NF}'; }
s=$(img staging); p=$(img prod)
echo "staging=$s"; echo "prod   =$p"
[ "$s" = "$p" ] && echo "OK: prod matches staging" || { echo "FAIL: prod differs from staging"; exit 1; }` },
        { type: 'code', lang: 'text', caption: 'Real output from Lab 3: first the passing case, then the same script after prod was set to the mutable tag latest.', source: r`staging=ghcr.io/acme/payments:abc1234
prod   =ghcr.io/acme/payments:abc1234
OK: prod matches staging
exit=0
staging=ghcr.io/acme/payments:abc1234
prod   =ghcr.io/acme/payments:latest
FAIL: prod differs from staging
exit=1` },
        { type: 'p', text: "Tag bumps can also be automated by watching the registry: Argo CD Image Updater polls for new tags matching a policy and updates the app, either by committing to Git or by changing Application parameters, and Flux has comparable image automation controllers. I prefer the Git write-back mode so Git stays the source of truth, and I still prefer a CI-opened PR where review matters, because a PR is where humans and checks attach. Track lead time from merge to prod and the age of promotion PRs to find the bottleneck. This guide did not verify Image Updater's current behaviour against its docs, so check them before adopting it." },
        { type: 'callout', tone: 'note', title: 'Noise in the first kustomize edit', text: "kustomize edit rewrites the whole kustomization.yaml in its own style (list items are re-indented and a newName field is added). The first edit on a hand-written file therefore produces a noisy diff, as the Lab 3 output shows. Run it once as a formatting commit, or write the files the way kustomize prints them, so later promotion diffs show only the tag." },
      ],
    },
    {
      id: 'secrets',
      title: 'Secrets in a repo everyone can read',
      blocks: [
        { type: 'p', text: "Everything in GitOps lives in Git, but the database password cannot. The wrong answer is the one that looks clever: a Kubernetes Secret manifest with a base64 value. Base64 is an encoding, not encryption, and anyone with read access to the repo decodes it in one command. If it was ever committed, rotate the password, because it is in the history. The right answers keep either ciphertext or a reference in Git, never the value." },
        { type: 'code', lang: 'bash', caption: 'Why base64 in Git is plaintext. The second line is the value from a committed Secret manifest.', source: r`printf 'password123' | base64
echo 'cGFzc3dvcmQxMjM=' | base64 -d; echo` },
        { type: 'code', lang: 'text', caption: 'Real output. One command from the stored form back to the secret.', source: r`cGFzc3dvcmQxMjM=
password123` },
        { type: 'table', caption: 'Three common designs. Behaviour summarised from the practice chains behind this guide and not re-verified against current project docs, so read those docs before adopting one.', head: ['Option', 'What Git holds', 'Who decrypts or fetches', 'Watch out for'], rows: [
          ['Sealed Secrets', 'A SealedSecret encrypted with the controller public key (kubeseal)', 'The controller in that cluster, with its private key', 'Ciphertext is tied to one cluster; back up the controller key or a rebuild cannot decrypt anything'],
          ['SOPS', 'Files with values encrypted by a KMS key or age', 'A tool at deploy time: native in Flux, a plugin such as KSOPS for Argo CD', 'Key access must exist wherever the render runs; diff stays readable because only values are encrypted'],
          ['External Secrets Operator', 'An ExternalSecret that names a key in AWS Secrets Manager, Vault or similar', 'The operator, which creates the Kubernetes Secret and refreshes it', 'The apiVersion changes between releases; pods using env vars need a restart to see a rotated value'],
        ] },
        { type: 'p', text: "I pick External Secrets Operator when a secret manager already exists, because rotation, access control and audit stay in one place and Git holds only pointers. I pick Sealed Secrets or SOPS for small setups with no external store. Either way the resulting Kubernetes Secret is only base64 inside the cluster, so lock down RBAC and consider etcd encryption at rest. Rotation needs a restart story: ESO refreshes the Secret object, but a pod that reads it as an environment variable keeps the old value until it restarts, while a mounted secret volume eventually updates. A reloader controller or a rollout triggered by a checksum annotation closes the gap. For disaster recovery, remember what Git cannot hold: the Sealed Secrets private key, the KMS or age key, and the external store itself must be recoverable separately." },
        { type: 'code', lang: 'yaml', caption: 'An ExternalSecret that reads the password from a cluster-wide store. secretStoreRef.kind picks namespaced SecretStore or cluster-wide ClusterSecretStore; remoteRef names the key in the external manager. Check the apiVersion served by the ESO release you install.', source: r`apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: payments-db
  namespace: payments
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets-manager
    kind: ClusterSecretStore
  target:
    name: payments-db
  data:
    - secretKey: password
      remoteRef:
        key: prod/payments/db` },
        { type: 'callout', tone: 'warning', title: 'Secrets and Helm determinism meet here', text: "A chart that generates a password with randAlphaNum or lookup works with helm install and misbehaves under Argo CD, because the render must be a pure function of Git. Create the Secret with ESO or Sealed Secrets and let the chart reference it by name; Lab 1 shows the non-determinism and the render-twice check that catches it." },
      ],
    },
    {
      id: 'progressive-delivery',
      title: 'Progressive delivery with Argo Rollouts',
      blocks: [
        { type: 'p', text: "GitOps tells you what is deployed. It does not tell you whether the new version is good. A plain Deployment rolls out by replacing pods and stops only if readiness probes fail, which catches crashes but not a 5 percent error rate or a latency regression. **Progressive delivery** limits the blast radius by exposing the new version to a fraction of traffic first and promoting or aborting on evidence. Argo Rollouts is a controller whose **Rollout** resource replaces a Deployment: same pod template, plus a strategy section." },
        { type: 'p', text: "A **canary** strategy is a list of steps. `setWeight` moves a percentage to the new version, `pause` holds (for a duration, or until promoted), and `analysis` runs an AnalysisRun and waits for the result. The Argo Rollouts docs say that a Successful analysis advances the rollout, a Failed or Error one aborts it, and an Inconclusive one pauses it. The automation lives in the **AnalysisTemplate**: it runs a query, usually against Prometheus, evaluates a `successCondition` against `result`, and tolerates up to `failureLimit` failures. A failed analysis aborts and shifts traffic back to the stable version without a human. Without a traffic router, weight is approximated by the ratio of canary to stable pods, which is coarse (10 percent of 6 replicas is not 10 percent of traffic); with an ingress or mesh integration you get exact percentages." },
        { type: 'p', text: "**Blue/green** is the other strategy. It brings up a full parallel copy of the new version, lets you test it with no user traffic, then switches everything at once and keeps the old copy for instant rollback. It costs double capacity briefly. I choose canary when I want real traffic to judge the change, and blue/green when I need a full-environment smoke test before an atomic switch. Both still run two versions together, so schema compatibility is still required." },
        { type: 'code', lang: 'yaml', caption: 'A canary Rollout: 10 percent, five minutes, then the error-rate analysis, then 50 percent. If the analysis fails the rollout aborts to the stable version.', source: r`apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: checkout
spec:
  replicas: 6
  selector:
    matchLabels:
      app: checkout
  strategy:
    canary:
      steps:
        - setWeight: 10
        - pause: { duration: 5m }
        - analysis:
            templates:
              - templateName: error-rate
        - setWeight: 50
        - pause: { duration: 10m }
  template:
    metadata:
      labels:
        app: checkout
    spec:
      containers:
        - name: checkout
          image: ghcr.io/acme/checkout:2.7.0` },
        { type: 'code', lang: 'yaml', caption: 'The blue/green alternative: the new ReplicaSet is reachable through previewService for testing, and autoPromotionEnabled false means a human or a job promotes it. Only the strategy block changes; the pod template stays.', source: r`  strategy:
    blueGreen:
      activeService: checkout
      previewService: checkout-preview
      autoPromotionEnabled: false` },
        { type: 'code', lang: 'yaml', caption: 'The AnalysisTemplate. The query is an error RATIO, so success means it stays low: result[0] <= 0.01. The inverted form (>=) passes bad canaries and fails good ones.', source: r`apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: error-rate
spec:
  metrics:
    - name: error-rate
      interval: 1m
      failureLimit: 1
      successCondition: result[0] <= 0.01
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: sum(rate(http_requests_total{app="checkout",code=~"5.."}[2m])) / sum(rate(http_requests_total{app="checkout"}[2m]))` },
        { type: 'p', text: "Getting the direction of the condition wrong is the classic bug, and so is a quiet canary. If the canary receives no traffic the query returns an empty result and `result[0]` is not a number, so the metric neither passes nor fails the way you expect. Tie metrics to your SLO, require a minimum request volume, and make an empty result count as a failure or an explicit inconclusive. The script below evaluates both directions on three cases so you can see the difference." },
        { type: 'code', lang: 'python', caption: 'analysis.py models the two conditions against a healthy canary, a bad one and an empty query result.', source: r`samples = {"healthy canary": 0.002, "bad canary": 0.08, "no traffic (empty result)": None}
for label, ratio in samples.items():
    result = [ratio] if ratio is not None else []
    inverted = bool(result) and result[0] >= 0.01
    correct = bool(result) and result[0] <= 0.01
    print(f"{label:28} inverted(>=0.01)={str(inverted):5}  correct(<=0.01)={str(correct):5}")` },
        { type: 'code', lang: 'text', caption: 'Real output of python3 -I analysis.py. The inverted condition marks the bad canary as a success and the healthy one as a failure. The empty result fails both, which is why you decide on purpose what no data means.', source: r`healthy canary               inverted(>=0.01)=False  correct(<=0.01)=True
bad canary                   inverted(>=0.01)=True   correct(<=0.01)=False
no traffic (empty result)    inverted(>=0.01)=False  correct(<=0.01)=False` },
        { type: 'callout', tone: 'practice', title: 'Practice: what the Argo Rollouts docs define', text: "The Argo Rollouts analysis documentation shows an AnalysisTemplate querying Prometheus with a successCondition of result[0] >= 0.95 for a success-rate ratio and failureLimit 3, and notes that Prometheus queries return a vector so index 0 is used. The step semantics quoted above (Successful advances, Failed or Error aborts, Inconclusive pauses) come from the Rollouts docs for canary steps. Rollouts was not installed or run for this guide. Source: Argo Rollouts documentation, features, analysis." },
      ],
    },
    {
      id: 'deletion-bootstrap',
      title: 'Cascading deletes, app-of-apps and rebuilding from Git',
      blocks: [
        { type: 'p', text: "Two paths in Argo CD can delete things you care about. The first is **prune**: a manifest removed from Git, or a path refactor that makes resources vanish from the render, is pruned on the next sync. The second is the **resources finalizer** on an Application. With `resources-finalizer.argocd.argoproj.io` in `metadata.finalizers`, deleting the Application also deletes everything it manages, and with the app-of-apps pattern that cascades through the children. The Argo docs say the default propagation is foreground cascading deletion, with `resources-finalizer.argocd.argoproj.io/background` for background. Without the finalizer, deleting an Application leaves the workloads running, which is the safer default for a root or platform app." },
        { type: 'p', text: "My guardrails are layered because any one of them can be misconfigured. Root and platform apps carry no cascading finalizer. Stateful resources such as PersistentVolumeClaims get the annotation `argocd.argoproj.io/sync-options: Prune=false,Delete=false`: the Argo docs show `Prune=false` to stop pruning a resource and `Delete=false` to keep it when the application is deleted. ApplicationSets use `preserveResourcesOnDeletion`. AppProjects restrict which destinations and kinds an app may touch, and RBAC limits who can delete Applications in prod. Beyond Argo, the volume's reclaim policy should be `Retain`, and there should be tested backups, because guardrails fail. The PersistentVolume reclaim policy Retain keeps the underlying volume and data after its claim is deleted; the Delete policy removes the backing volume." },
        { type: 'code', lang: 'yaml', caption: 'A PVC protected from prune and from app deletion. The annotation key is sync-options (plural): a misspelled key is ignored silently and the protection is imaginary, which is what Lab 4 checks for.', source: r`apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: payments-data
  annotations:
    argocd.argoproj.io/sync-options: Prune=false,Delete=false
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 50Gi` },
        { type: 'code', lang: 'yaml', caption: 'An AppProject as a second guardrail: apps in this project may only use this repo, may only deploy to payments namespaces on the local cluster, and may not create Namespaces or ResourceQuotas. Check the field names against the AppProject spec for your Argo CD version.', source: r`apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata:
  name: payments
  namespace: argocd
spec:
  sourceRepos:
    - https://github.com/acme/config.git
  destinations:
    - server: https://kubernetes.default.svc
      namespace: 'payments-*'
  clusterResourceWhitelist: []
  namespaceResourceBlacklist:
    - group: ''
      kind: ResourceQuota` },
        { type: 'p', text: "**App-of-apps** is the bootstrap pattern: one root Application whose source directory contains child Application manifests, so syncing the root creates and manages all the others. ApplicationSets are the generated alternative, and the two are often combined (a root app deploys the ApplicationSets). Rebuilding after losing a cluster is then: create the cluster with Terraform, install Argo CD, apply one root Application, and Argo pulls the rest, platform add-ons first through sync waves, workloads after. That is tens of minutes dominated by node provisioning, and it is worth rehearsing in a scratch cluster on a schedule, because an untested recovery is a hope, not a plan." },
        { type: 'code', lang: 'yaml', caption: 'A root Application. It points at the apps directory, where each file is a child Application or ApplicationSet. No cascading finalizer: deleting the root does not delete the children. prune: true so removals in Git propagate.', source: r`apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/acme/config.git
    targetRevision: main
    path: apps
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated:
      prune: true
      selfHeal: true` },
        { type: 'table', caption: 'What Git does not contain and must be recovered separately. Put this list in the recovery runbook and time the restore as your RTO.', head: ['Not in Git', 'Where it must live instead', 'How you prove it works'], rows: [
          ['Sealed Secrets private key, KMS or age keys', 'Offline backup or the cloud KMS itself', 'Rebuild a scratch cluster and decrypt one secret'],
          ['Persistent data (databases, volumes)', 'Backups, snapshots, tools such as Velero', 'Restore into a scratch namespace and read the data'],
          ['Cluster-external resources: DNS, load balancers, IAM', 'Terraform or other IaC state', 'terraform plan shows no diff on a clean checkout'],
          ['Argo CD bootstrap credentials (repo token)', 'Secret manager or the install runbook', 'A fresh Argo CD can clone the config repo'],
        ] },
        { type: 'callout', tone: 'practice', title: 'Practice: what the Argo CD docs say about deletion', text: "The Argo CD app deletion page states that deleting an Application that carries the resources finalizer cascades to its resources, that the finalizer is how app-of-apps cascading deletion is enabled, and that foreground cascading is the default propagation. The sync options page documents Prune=false, Prune=confirm and Delete=false as annotations or Application-level defaults. Source: Argo CD stable docs, app deletion and sync options pages." },
      ],
    },
    {
      id: 'lab-1-helm',
      title: 'Lab 1: Build a Helm chart, layer values, and break it on purpose',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 1 setup: 25 minutes', text: "Prerequisites: Helm 3 (output below is from 3.15.4) and Python 3 with PyYAML for one check. No cluster needed. Run everything in a throwaway directory. Everything in this lab was run; the output blocks are real, trimmed where noted." },
        { type: 'p', text: "Goal: create a small chart, watch values layering (including a list being replaced), then trigger three failures on purpose: a schema violation, a type error from a missing quote, and a non-deterministic render. You will end with a render-twice check you can reuse in CI." },
        { type: 'list', ordered: true, items: [
          'Create the directory and the chart files with the script below.',
          'Run helm lint and helm template with two values files and a --set, and find the env list in the output.',
          'Change replicaCount to a string and read the schema error from helm lint.',
          'Remove the quote filter from the port and check the rendered type with the Python snippet.',
          'Add a template that uses randAlphaNum and run the render-twice diff.',
          'Run the cleanup.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Step 1. Writes the chart used throughout this guide. Notice the checksum annotation in deployment.yaml and the schema that requires an integer replicaCount.', source: r`mkdir -p ~/gitops-lab/lab1/payments/templates ~/gitops-lab/lab1/values && cd ~/gitops-lab/lab1/payments
cat > Chart.yaml <<'EOF'
apiVersion: v2
name: payments
description: Demo service chart
type: application
version: 0.1.0
appVersion: "1.4.2"
EOF
cat > values.yaml <<'EOF'
replicaCount: 2
image:
  repository: ghcr.io/acme/payments
  tag: "1.4.2"
port: 8080
env:
  - name: LOG_LEVEL
    value: info
  - name: REGION
    value: eu-west-1
config:
  featureX: "off"
EOF
cat > values.schema.json <<'EOF'
{
  "$schema": "https://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["replicaCount", "image"],
  "properties": {
    "replicaCount": { "type": "integer", "minimum": 1 },
    "port": { "type": "integer" },
    "image": {
      "type": "object",
      "required": ["repository", "tag"],
      "properties": { "repository": { "type": "string" }, "tag": { "type": "string" } }
    }
  }
}
EOF
cat > templates/_helpers.tpl <<'EOF'
{{- define "payments.labels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}
EOF
cat > templates/configmap.yaml <<'EOF'
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Release.Name }}-config
  labels:
    {{- include "payments.labels" . | nindent 4 }}
data:
  featureX: {{ .Values.config.featureX | quote }}
EOF
cat > templates/deployment.yaml <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
  labels:
    {{- include "payments.labels" . | nindent 4 }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app.kubernetes.io/instance: {{ .Release.Name }}
  template:
    metadata:
      labels:
        {{- include "payments.labels" . | nindent 8 }}
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
    spec:
      containers:
        - name: app
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          env:
            - name: PORT
              value: {{ .Values.port | quote }}
            {{- toYaml .Values.env | nindent 12 }}
EOF
cd ..
printf 'replicaCount: 2\n' > values/base.yaml
printf 'replicaCount: 6\nenv:\n  - name: LOG_LEVEL\n    value: warn\n' > values/prod.yaml` },
        { type: 'code', lang: 'bash', caption: 'Step 2. Layer base.yaml, then prod.yaml, then --set.', source: r`helm lint payments -f values/prod.yaml
helm template payments payments -f values/base.yaml -f values/prod.yaml --set image.tag=1.4.3` },
        { type: 'p', text: "Expected observation (real output, Deployment excerpt): replicas is 6, the image tag is 1.4.3 from --set, and the env list holds PORT and LOG_LEVEL only. REGION from the chart default is gone because prod.yaml supplied its own env list and lists are replaced." },
        { type: 'code', lang: 'text', caption: 'Real output (Helm 3.15.4), trimmed.', source: r`==> Linting payments
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
...
  replicas: 6
...
          image: "ghcr.io/acme/payments:1.4.3"
          env:
            - name: PORT
              value: "8080"
            - name: LOG_LEVEL
              value: warn` },
        { type: 'p', text: "**Break it on purpose, part 1: schema.** Set replicaCount to a string. A schema turns a late, confusing failure into an immediate one with the field name in the message." },
        { type: 'code', lang: 'bash', caption: 'Step 3. The --set value three is a string; the schema demands an integer.', source: r`helm lint payments --set replicaCount=three` },
        { type: 'code', lang: 'text', caption: 'Real output, trimmed to the error lines. Symptom: lint fails. Cause: the schema in values.schema.json. Fix: pass an integer. Prevention: keep the schema and run helm lint in CI.', source: r`==> Linting payments
[INFO] Chart.yaml: icon is recommended

[ERROR] values.yaml: - replicaCount: Invalid type. Expected: integer, given: string

[ERROR] templates/: values don't meet the specifications of the schema(s) in the following chart(s):
payments:
- replicaCount: Invalid type. Expected: integer, given: string` },
        { type: 'p', text: "**Break it on purpose, part 2: the missing quote.** Remove the quote filter from the port, render, and look at the YAML type of each env value. A Kubernetes API server rejects an integer where a string is required; checking that against a cluster (kubectl apply --dry-run=server) was not run here, but the type below is what it would reject." },
        { type: 'code', lang: 'bash', caption: 'Step 4. Writing through a second file avoids sed -i differences between GNU and BSD. The last line restores the quote.', source: r`cp payments/templates/deployment.yaml deployment.yaml.good
sed 's/{{ .Values.port | quote }}/{{ .Values.port }}/' deployment.yaml.good > payments/templates/deployment.yaml
helm template payments payments > bad.yaml
python3 -I - <<'EOF'
import yaml
for d in yaml.safe_load_all(open("bad.yaml")):
    if d and d["kind"] == "Deployment":
        for e in d["spec"]["template"]["spec"]["containers"][0]["env"]:
            print(e["name"], type(e["value"]).__name__)
EOF
cp deployment.yaml.good payments/templates/deployment.yaml` },
        { type: 'code', lang: 'text', caption: 'Real output. PORT is an int.', source: r`PORT int
LOG_LEVEL str
REGION str` },
        { type: 'p', text: "**Break it on purpose, part 3: non-determinism.** Add a Secret template that generates a password inside the chart, then render twice and diff. Argo CD would see a different manifest on every refresh. Then replace it with a lookup, which behaves differently from helm install because helm template has no cluster to ask." },
        { type: 'code', lang: 'bash', caption: 'Step 5. The render-twice check. A diff exit code of 1 fails the gate.', source: r`cat > payments/templates/secret.yaml <<'EOF'
apiVersion: v1
kind: Secret
metadata:
  name: {{ .Release.Name }}-db
stringData:
  password: {{ randAlphaNum 12 | quote }}
EOF
helm template payments payments > r1.yaml
helm template payments payments > r2.yaml
diff r1.yaml r2.yaml && echo same

cat > payments/templates/secret.yaml <<'EOF'
{{- $existing := lookup "v1" "Secret" .Release.Namespace "payments-db" -}}
apiVersion: v1
kind: Secret
metadata:
  name: payments-db
stringData:
  password: {{ if $existing }}"reuse"{{ else }}"generated-new"{{ end }}
EOF
helm template payments payments | grep password` },
        { type: 'code', lang: 'text', caption: 'Real output. The random password differs between renders (values are machine-specific and will differ on your run). With lookup, helm template always takes the else branch because there is no cluster, so the chart cannot tell whether the Secret exists.', source: r`8c8
<   password: "9MSC40rugOCq"
---
>   password: "dRQPQdBhS9mS"
  password: "generated-new"` },
        { type: 'p', text: "Debug this: the symptom is a permanent OutOfSync that no sync fixes. The first command is the diff between two renders, the cause is a function that depends on time, randomness or cluster state, and the fix is to move the value out of the chart (a pre-created Secret referenced by name). Remove the secret template when you are done." },
        { type: 'code', lang: 'bash', caption: 'Cleanup of the scratch files only. Keep the chart and values: Lab 2 part 3 reuses them, and the last lab removes the whole lab directory.', source: r`rm payments/templates/secret.yaml bad.yaml r1.yaml r2.yaml deployment.yaml.good` },
      ],
    },
    {
      id: 'lab-2-kustomize',
      title: 'Lab 2: Kustomize overlays, patches, the HPA fix and a Helm chart inside Kustomize',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 2 setup: 30 minutes', text: "Prerequisites: kustomize 5 (output is from 5.6.0) and, for part 4, the Lab 1 chart. No cluster needed. All commands in this lab were run; output is real and trimmed where marked." },
        { type: 'p', text: "Goal: build a base with two containers and three overlays, read an environment diff, then see three failures: a wrong relative path, a JSON patch that deletes the sidecar, and the missing --enable-helm flag. You will also remove spec.replicas from the prod overlay, the fix for the HPA fight." },
        { type: 'list', ordered: true, items: [
          'Create the base and the three overlays with the script below.',
          'Build prod and diff dev against prod.',
          'Break the base path in dev and read the error; then restore it.',
          'Add the JSON patch that removes spec.replicas and confirm the field is gone from the build.',
          'Replace the containers list with a JSON patch and watch the sidecar disappear.',
          'Inflate the Lab 1 chart through Kustomize with and without --enable-helm.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Step 1. Base with an app and a sidecar container; the prod overlay has a strategic merge patch and a JSON 6902 patch.', source: r`mkdir -p ~/gitops-lab/lab2/config/apps/payments/base ~/gitops-lab/lab2/config/apps/payments/overlays/{dev,staging,prod}
cd ~/gitops-lab/lab2/config/apps/payments
cat > base/deployment.yaml <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
spec:
  replicas: 2
  selector:
    matchLabels:
      app: payments
  template:
    metadata:
      labels:
        app: payments
    spec:
      containers:
        - name: app
          image: ghcr.io/acme/payments:0.0.0
          ports:
            - containerPort: 8080
        - name: sidecar
          image: ghcr.io/acme/log-shipper:2.1.0
EOF
cat > base/service.yaml <<'EOF'
apiVersion: v1
kind: Service
metadata:
  name: payments
spec:
  selector:
    app: payments
  ports:
    - port: 80
      targetPort: 8080
EOF
cat > base/kustomization.yaml <<'EOF'
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
EOF
for e in dev staging prod; do
  case $e in dev) tag=1.4.3;; *) tag=1.4.2;; esac
  cat > overlays/$e/kustomization.yaml <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: payments-$e
resources:
  - ../../base
images:
  - name: ghcr.io/acme/payments
    newTag: $tag
EOF
done
cat > overlays/prod/replicas-patch.yaml <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
spec:
  replicas: 6
  template:
    spec:
      containers:
        - name: app
          resources:
            limits:
              memory: 512Mi
EOF
cat >> overlays/prod/kustomization.yaml <<'EOF'
patches:
  - path: replicas-patch.yaml
  - target:
      kind: Service
      name: payments
    patch: |-
      - op: replace
        path: /spec/ports/0/port
        value: 8443
EOF` },
        { type: 'code', lang: 'bash', caption: 'Step 2. Build prod, then diff dev against prod. The diff output is the same as the one shown in the Kustomize section: seven differences, all intended.', source: r`kustomize build overlays/prod
diff <(kustomize build overlays/dev) <(kustomize build overlays/prod)` },
        { type: 'p', text: "Expected observation: the prod build shows replicas 6, port 8443, namespace payments-prod, image tag 1.4.2, and a memory limit on the app container only. The sidecar keeps its image and has no limit." },
        { type: 'p', text: "**Break it on purpose, part 1: the relative path.** Paths are relative to the kustomization file. From overlays/dev, ../base points at overlays/base, which does not exist." },
        { type: 'code', lang: 'bash', caption: 'Step 3. Break and restore the path. The error is long because it prints absolute paths; read the first and last parts.', source: r`sed -i.bak 's#\.\./\.\./base#../base#' overlays/dev/kustomization.yaml
kustomize build overlays/dev 2>&1 | cut -c1-170
mv overlays/dev/kustomization.yaml.bak overlays/dev/kustomization.yaml
kustomize build overlays/dev | grep -c kind` },
        { type: 'code', lang: 'text', caption: 'Real output, first line trimmed to 170 characters, then the restored build printing 2 (a Service and a Deployment). Symptom: accumulating resources fails. Cause: no directory at overlays/base. Fix: ../../base.', source: r`Error: accumulating resources: accumulation err='accumulating resources from '../base': evalsymlink failure on '/.../lab2/config/apps/payments/overlays/base' : lstat ...: no such file or directory': must build at directory: not a valid directory: ...
2` },
        { type: 'p', text: "**The HPA fix.** If an HPA owns replicas in prod, Git should not set it. Add a JSON patch that removes the field, then build." },
        { type: 'code', lang: 'bash', caption: 'Step 4. Append a remove patch to the prod overlay. Appended to the patches list, it runs after the strategic merge that set 6.', source: r`cat > overlays/prod/remove-replicas.yaml <<'EOF'
- op: remove
  path: /spec/replicas
EOF
cat >> overlays/prod/kustomization.yaml <<'EOF'
  - path: remove-replicas.yaml
    target:
      kind: Deployment
      name: payments
EOF
kustomize build overlays/prod | grep -c replicas` },
        { type: 'p', text: "Expected observation: grep -c prints 0, because no line of the rendered prod build mentions replicas any more (the Deployment now contains selector and template but no replicas field). With no value in Git, self-heal has nothing to revert and the HPA keeps ownership." },
        { type: 'p', text: "**Break it on purpose, part 2: the JSON patch that replaces a list.** Create a second overlay that replaces the entire containers list with the app container only." },
        { type: 'code', lang: 'bash', caption: 'Step 5. A throwaway overlay that replaces spec.template.spec.containers wholesale.', source: r`mkdir -p ../payments-bad && cp -r base ../payments-bad/base && mkdir ../payments-bad/ov && cd ../payments-bad/ov
cat > kustomization.yaml <<'EOF'
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../base
patches:
  - target:
      kind: Deployment
      name: payments
    patch: |-
      - op: replace
        path: /spec/template/spec/containers
        value:
          - name: app
            image: ghcr.io/acme/payments:9.9.9
EOF
kustomize build . | grep -E 'name: (app|sidecar)|image:'` },
        { type: 'code', lang: 'text', caption: 'Real output. The sidecar is gone. Fix: a strategic merge patch naming only the app container, or the images transformer for a tag change.', source: r`      - image: ghcr.io/acme/payments:9.9.9
        name: app` },
        { type: 'p', text: "**Part 3: Helm inside Kustomize.** Kustomize can inflate a chart. It shells out to helm, so it refuses unless you pass --enable-helm. This part uses the Lab 1 chart copied next to the overlay." },
        { type: 'code', lang: 'bash', caption: 'Step 6. The overlay inflates the local chart with prod values and adds a memory limit with a JSON patch.', source: r`mkdir -p ~/gitops-lab/lab2/helm/charts ~/gitops-lab/lab2/helm/overlay
cp -r ~/gitops-lab/lab1/payments ~/gitops-lab/lab2/helm/charts/payments
cp ~/gitops-lab/lab1/values/prod.yaml ~/gitops-lab/lab2/helm/overlay/values-prod.yaml
cd ~/gitops-lab/lab2/helm/overlay
cat > kustomization.yaml <<'EOF'
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: payments-prod
helmGlobals:
  chartHome: ../charts
helmCharts:
  - name: payments
    releaseName: payments
    valuesFile: values-prod.yaml
patches:
  - target:
      kind: Deployment
      name: payments
    patch: |-
      - op: add
        path: /spec/template/spec/containers/0/resources
        value:
          limits:
            memory: 256Mi
EOF
kustomize build . 2>&1 | tail -1
kustomize build --enable-helm . | sed -n '16,45p'` },
        { type: 'code', lang: 'text', caption: 'Real output, trimmed. Without the flag the build ends with the message below. With it, you get the chart rendered with prod values, the namespace set by Kustomize and the memory limit from the patch.', source: r`: must specify --enable-helm
...
  replicas: 6
...
        checksum/config: 8a5908511a010885de16e34dcfc2519570bbd4f508f3d335df91678f8f05a4f2
...
        image: ghcr.io/acme/payments:1.4.2
        name: app
        resources:
          limits:
            memory: 256Mi` },
      ],
    },
    {
      id: 'lab-3-promotion',
      title: 'Lab 3: Promote an image through dev, staging and prod in a local Git repo',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 3 setup: 20 minutes', text: "Prerequisites: git, kustomize, and the Lab 2 config tree (re-create it with the Lab 2 script if you removed it). Everything runs in a local repository with no remote, so nothing leaves your machine. All commands were run and the output is real." },
        { type: 'p', text: "Goal: act out the promotion flow with plain Git. CI proposes a tag bump on a branch, you merge it, you copy the same tag to staging and prod, and a gate script proves prod runs what staging runs. Then you break the gate with a mutable tag." },
        { type: 'list', ordered: true, items: [
          'Turn the config tree into a Git repository and commit it.',
          'Branch, bump the dev image tag with kustomize edit set image, commit, and read the diff.',
          'Merge the branch, then promote the same tag to staging with a commit.',
          'Create the promote-check.sh gate and run it; promote to prod and run it again.',
          'Break it on purpose: set prod to the mutable tag latest and run the gate.',
          'Run the cleanup.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Steps 1 to 3. -b main makes the branch name explicit. The CI bump is a branch plus one command; the merge here is a fast-forward standing in for a reviewed PR.', source: r`cd ~/gitops-lab/lab2/config
git init -q -b main . && git config user.email lab@example.com && git config user.name lab
git add -A && git commit -qm "initial config" && git log --oneline
git switch -q -c bump/payments-abc1234
(cd apps/payments/overlays/dev && kustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:abc1234)
git commit -qam "payments: deploy abc1234 to dev"
git diff main -- apps/payments/overlays/dev
git switch -q main && git merge -q --ff-only bump/payments-abc1234` },
        { type: 'code', lang: 'text', caption: 'Real output. Expected observation: the dev tag changes to abc1234, but the diff is noisier than one line because kustomize edit rewrites the file in its own style (indentation and a newName field). Reformat once, then later diffs are one line.', source: r`d3b120b initial config
diff --git a/apps/payments/overlays/dev/kustomization.yaml b/apps/payments/overlays/dev/kustomization.yaml
@@ -2,7 +2,8 @@ apiVersion: kustomize.config.k8s.io/v1beta1
 kind: Kustomization
 namespace: payments-dev
 resources:
-  - ../../base
+- ../../base
 images:
-  - name: ghcr.io/acme/payments
-    newTag: 1.4.3
+- name: ghcr.io/acme/payments
+  newName: ghcr.io/acme/payments
+  newTag: abc1234` },
        { type: 'code', lang: 'bash', caption: 'Steps 3 and 4. Read the tag that dev renders, copy it to staging, create the gate, then promote prod.', source: r`TAG=$(kustomize build apps/payments/overlays/dev | grep 'payments:' | awk -F: '{print $NF}'); echo "tag=$TAG"
(cd apps/payments/overlays/staging && kustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:$TAG)
git commit -qam "payments: promote $TAG to staging"

cat > promote-check.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
img() { kustomize build "apps/payments/overlays/$1" | awk '/image: ghcr.io\/acme\/payments/ {print $NF}'; }
s=$(img staging); p=$(img prod)
echo "staging=$s"; echo "prod   =$p"
[ "$s" = "$p" ] && echo "OK: prod matches staging" || { echo "FAIL: prod differs from staging"; exit 1; }
EOF
chmod +x promote-check.sh
./promote-check.sh; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output of the first gate run. Prod still runs 1.4.2 from the initial commit, so it differs from staging. The awk field must be $NF: with the wrong field the script prints the word image: for both sides and passes for the wrong reason, so always test a gate against a known-bad input.', source: r`tag=abc1234
staging=ghcr.io/acme/payments:abc1234
prod   =ghcr.io/acme/payments:1.4.2
FAIL: prod differs from staging
exit=1` },
        { type: 'code', lang: 'bash', caption: 'Promote prod with the same tag, then break the gate with a mutable tag.', source: r`(cd apps/payments/overlays/prod && kustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:abc1234)
./promote-check.sh; echo "exit=$?"
git commit -qam "payments: promote abc1234 to prod"

(cd apps/payments/overlays/prod && kustomize edit set image ghcr.io/acme/payments=ghcr.io/acme/payments:latest)
./promote-check.sh; echo "exit=$?"
git checkout -q -- apps/payments/overlays/prod` },
        { type: 'code', lang: 'text', caption: 'Real output. After promotion the gate passes. After the mutable tag it fails with exit 1. Break it on purpose complete: the gate is the part of the design that turns build once, promote the same artifact into a checked property.', source: r`staging=ghcr.io/acme/payments:abc1234
prod   =ghcr.io/acme/payments:abc1234
OK: prod matches staging
exit=0
staging=ghcr.io/acme/payments:abc1234
prod   =ghcr.io/acme/payments:latest
FAIL: prod differs from staging
exit=1` },
        { type: 'code', lang: 'bash', caption: 'Final state: three small commits, one per environment, which is the audit trail a promotion should leave. Read it with git log and with git diff HEAD~3 HEAD --stat.', source: r`git log --oneline
git diff --stat HEAD~3 HEAD -- apps/payments/overlays/dev apps/payments/overlays/staging | tail -3` },
        { type: 'code', lang: 'text', caption: 'Real output. Commit hashes differ on every run.', source: r`53c6456 payments: promote abc1234 to prod
1034a7d payments: promote abc1234 to staging
33b65d1 payments: deploy abc1234 to dev
2091284 initial config
 apps/payments/overlays/dev/kustomization.yaml     | 7 ++++---
 apps/payments/overlays/staging/kustomization.yaml | 7 ++++---
 2 files changed, 8 insertions(+), 6 deletions(-)` },
        { type: 'p', text: "Extension (not run): replace the tag with a digest, ghcr.io/acme/payments@sha256:<digest>, and compare digests in the gate. kustomize edit set image accepts the @sha256 form and the build renders image@sha256:... as the image; this was checked with a made-up digest. A real pipeline reads the digest from the registry after the push." },
        { type: 'p', text: "Cleanup for Labs 1 to 3: nothing in these labs touches anything outside the lab directory, and Lab 4 ends with the command that removes the whole directory. Labs 2 and 3 share one tree on purpose so the promotion lab starts from the overlays you built." },
      ],
    },
    {
      id: 'lab-4-argo-manifests',
      title: 'Lab 4: Lint Argo CD manifests offline, then dry-run them against a cluster',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 4 setup: 25 minutes for parts 1 and 2; part 3 needs a kind cluster with Argo CD installed', text: "Prerequisites: Python 3 with PyYAML. Parts 1 and 2 need no cluster and were run. Part 3 (server-side dry-run against a kind cluster with Argo CD installed) was not run for this guide, because installing Argo CD means applying cluster-changing manifests; its outputs are described as you should see something like." },
        { type: 'p', text: "Goal: catch the four classic Argo CD configuration mistakes in a pre-merge check, with no cluster: a fixed ApplicationSet template name, a misspelled sync-options annotation, a cascading finalizer on a root app, and prune: false with automated sync. You will write three manifests with those mistakes, a linter, watch it fail, fix them and watch it pass." },
        { type: 'list', ordered: true, items: [
          'Create the three manifests below, which contain four deliberate mistakes.',
          'Create argo-lint.py and run it; read the four warnings.',
          'Fix each mistake and rerun until the linter exits 0.',
          'Optional, needs a cluster: install Argo CD in a kind cluster and run kubectl apply --dry-run=server -f argo/ to let the API server validate the schemas.',
          'Run the cleanup.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Step 1. Each file hides a mistake from this guide: the ApplicationSet name has no parameter, the PVC annotation key is singular, the root app has the cascading finalizer and prune is false.', source: r`mkdir -p ~/gitops-lab/lab4/argo && cd ~/gitops-lab/lab4
cat > argo/payments-appset.yaml <<'EOF'
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: payments
  namespace: argocd
spec:
  generators:
    - list:
        elements:
          - env: dev
          - env: staging
          - env: prod
  template:
    metadata:
      name: payments
    spec:
      project: default
      source:
        repoURL: https://github.com/acme/config.git
        targetRevision: main
        path: 'apps/payments/overlays/{{env}}'
      destination:
        server: https://kubernetes.default.svc
        namespace: 'payments-{{env}}'
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
        syncOptions:
          - CreateNamespace=true
EOF
cat > argo/root-app.yaml <<'EOF'
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
  finalizers:
    - resources-finalizer.argocd.argoproj.io
spec:
  project: default
  source:
    repoURL: https://github.com/acme/config.git
    targetRevision: main
    path: apps
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated:
      prune: false
      selfHeal: true
EOF
cat > argo/pvc.yaml <<'EOF'
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: payments-data
  annotations:
    argocd.argoproj.io/sync-option: Prune=false
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 50Gi
EOF` },
        { type: 'code', lang: 'python', caption: 'Step 2. argo-lint.py. Notice the allowlist of annotation keys: an unknown key under the argocd.argoproj.io prefix is almost always a typo and is ignored silently by Argo CD, so the protection you thought you had does not exist.', source: r`import sys, glob, yaml

KNOWN = {"argocd.argoproj.io/sync-options", "argocd.argoproj.io/sync-wave",
         "argocd.argoproj.io/hook", "argocd.argoproj.io/hook-delete-policy",
         "argocd.argoproj.io/compare-options", "argocd.argoproj.io/manifest-generate-paths"}
problems = []

for path in sorted(glob.glob(sys.argv[1] + "/*.yaml")):
    for doc in yaml.safe_load_all(open(path)):
        if not doc:
            continue
        kind, meta = doc["kind"], doc["metadata"]
        where = f'{path}: {kind}/{meta["name"]}'
        for key in meta.get("annotations", {}):
            if key.startswith("argocd.argoproj.io/") and key not in KNOWN:
                problems.append(f"{where}: unknown annotation key {key} (silently ignored by Argo CD)")
        if kind == "ApplicationSet":
            name = doc["spec"]["template"]["metadata"]["name"]
            if "{{" not in name:
                problems.append(f"{where}: template name {name!r} has no parameter, generated apps will collide")
        if kind == "Application":
            if "resources-finalizer.argocd.argoproj.io" in meta.get("finalizers", []):
                problems.append(f"{where}: cascading finalizer set, deleting this app deletes everything it manages")
            auto = doc["spec"].get("syncPolicy", {}).get("automated")
            if auto and auto.get("prune") is False:
                problems.append(f"{where}: automated sync with prune=false, deletions in Git leave orphans")

for p in problems:
    print("WARN", p)
print(f"{len(problems)} problem(s)")
sys.exit(1 if problems else 0)` },
        { type: 'code', lang: 'bash', caption: 'Run the linter. Save the script as argo-lint.py first.', source: r`python3 -I argo-lint.py argo; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output. Four warnings, one per mistake. Symptom to cause: each warning names the file, the resource and the consequence, which is what a reviewer needs.', source: r`WARN argo/payments-appset.yaml: ApplicationSet/payments: template name 'payments' has no parameter, generated apps will collide
WARN argo/pvc.yaml: PersistentVolumeClaim/payments-data: unknown annotation key argocd.argoproj.io/sync-option (silently ignored by Argo CD)
WARN argo/root-app.yaml: Application/root: cascading finalizer set, deleting this app deletes everything it manages
WARN argo/root-app.yaml: Application/root: automated sync with prune=false, deletions in Git leave orphans
4 problem(s)
exit=1` },
        { type: 'p', text: "Find the fault in each warning and fix it: add a parameter to the template name, make the key plural, delete the finalizers block from the root app, and set prune: true. Then rerun the linter." },
        { type: 'code', lang: 'bash', caption: 'Step 3. The four fixes as sed commands (sed -i.bak works on GNU and BSD).', source: r`sed -i.bak "s/      name: payments$/      name: 'payments-{{env}}'/" argo/payments-appset.yaml
sed -i.bak 's/sync-option:/sync-options:/' argo/pvc.yaml
sed -i.bak '/finalizers:/,+1d' argo/root-app.yaml
sed -i.bak 's/prune: false/prune: true/' argo/root-app.yaml
rm argo/*.bak
python3 -I argo-lint.py argo; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output. The check passes. Put it in CI on the config repo so these four mistakes cannot be merged.', source: r`0 problem(s)
exit=0` },
        { type: 'p', text: "Part 3, with a cluster (not run). Create a kind cluster, install Argo CD following the Getting Started page of the Argo CD docs, then let the API server validate the manifests with a server-side dry run, which checks them against the installed CRD schemas and admission webhooks without creating anything. A project hook may block mutating kubectl commands, and a dry run does not mutate, but confirm your environment allows it first." },
        { type: 'code', lang: 'bash', caption: 'Part 3 commands, not run for this guide. You should see something like one line per object ending in (server dry run), and an error naming the field for any schema mistake.', source: r`kind create cluster --name gitops-lab
kubectl apply --dry-run=server -f argo/
# you should see something like:
# applicationset.argoproj.io/payments created (server dry run)
# application.argoproj.io/root created (server dry run)
# persistentvolumeclaim/payments-data created (server dry run)
kind delete cluster --name gitops-lab` },
        { type: 'code', lang: 'bash', caption: 'Cleanup for all four labs. The path is named exactly.', source: r`rm -r ~/gitops-lab` },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: five Argo CD and Helm failures',
      blocks: [
        { type: 'p', text: "These are the failures that recur in real GitOps setups. The commands are the order I run them in: first separate whether Argo can render, whether it can apply, and whether it applied but still sees a diff. The Argo CD commands need a live system and were not run for this guide; the Helm and Kustomize checks in the scenarios were run in Labs 1 to 3. Triage order: manifest generation, then apply, then permanent diff, then Argo's own health." },
        { type: 'callout', tone: 'example', title: 'Scenario 1: permanently OutOfSync right after a clean sync', text: "Symptom: the sync succeeds, the app is Synced for a moment, then OutOfSync again, forever. First three commands: argocd app diff payments (shows the exact field), kubectl get deploy payments -o yaml (read managedFields to see who wrote it), kubectl get hpa,mutatingwebhookconfigurations. What the output tells you: a diff on spec.replicas with an HPA present means two writers; a diff on added sidecars or defaulted fields means an admission webhook or operator mutates the object. Root cause: a controller legitimately owns a field that Git also declares. Fix: remove the field from Git (the Lab 2 JSON patch), or add a narrow ignoreDifferences entry with RespectIgnoreDifferences=true. Prevention: write down which controller owns each mutated field, and never disable self-heal for the whole app to hide one field." },
        { type: 'callout', tone: 'example', title: 'Scenario 2: ComparisonError and a render that looks stale', text: "Symptom: the app shows a ComparisonError condition, or a merged fix does not show up. First three commands: argocd app get payments --hard-refresh (clears the cached render), kubectl -n argocd logs deploy/argocd-repo-server --tail=100, and the same render locally with helm template or kustomize build on the same revision. What each tells you: a hard refresh that fixes it means a stale cache; a repo-server log line naming a chart value, a path or a credential is the real error; a local render that fails the same way proves the problem is in Git, not in Argo. Root cause is usually a bad value, a wrong relative path (Lab 2) or an unreachable repo. Fix: correct the manifest or credential. Prevention: run the same helm template or kustomize build in CI on every PR." },
        { type: 'callout', tone: 'example', title: 'Scenario 3: the sync hangs on a wave', text: "Symptom: the sync sits in Progressing for an hour on a custom resource that looks fine in the cluster. First three commands: argocd app get payments (which resource is Progressing), kubectl get widget my-widget -o yaml (its status block), kubectl -n argocd get cm argocd-cm -o yaml (any health customization). What it tells you: if the live status is ready but Argo says Progressing, Argo has no health logic for that kind or the logic reads a field the operator does not set. Root cause: no custom health check, or the operator itself is crash-looping so status is never written. Fix: first fix the operator if it is unhealthy; otherwise add a Lua health check under resource.customizations.health.<group>_<kind> and test it on live objects. Prevention: keep health checks in Git next to the Argo CD configuration." },
        { type: 'callout', tone: 'example', title: 'Scenario 4: sync fails with metadata.annotations too long', text: "Symptom: applying a large CRD fails with 'metadata.annotations: Too long: must have at most 262144 bytes'. First three commands: argocd app get payments (which resource failed), kubectl get crd <name> -o json | wc -c (size of the object), argocd app sync payments --dry-run. What it tells you: client-side apply stores the whole manifest in the last-applied-configuration annotation, and a big CRD exceeds the per-object annotation limit of 256 KiB. Root cause: client-side apply, not the Git file size. Fix: add the sync option ServerSideApply=true, which tracks ownership in managedFields instead; it changes field-ownership semantics, so try it on a non-critical app first. Prevention: set ServerSideApply=true when you install large CRDs. This scenario is taken from the practice chains behind this guide and was not re-verified against the Argo CD docs." },
        { type: 'callout', tone: 'example', title: 'Scenario 5: a chart rotates a password on every refresh', text: "Symptom: a Helm app is permanently OutOfSync, or with auto-sync the database password changes every few minutes and clients fail to log in. First three commands: helm template ... > r1.yaml and again > r2.yaml, then diff r1.yaml r2.yaml, then grep -rn 'randAlphaNum\\|lookup\\|now' templates/. What it tells you: a diff between two renders of the same commit means the render is not deterministic; the grep finds the function. Root cause: the template generates or looks up a value, and Argo renders with helm template, where lookup returns empty (Lab 1). Fix: remove generation from the chart and reference a Secret created by ESO, Sealed Secrets or the owning system. Prevention: the render-twice diff as a CI gate." },
        { type: 'code', lang: 'bash', caption: 'The first-look commands as a block you can paste into a runbook. Needs a live Argo CD and cluster; not run for this guide.', source: r`argocd app get payments --hard-refresh
argocd app diff payments
kubectl -n argocd logs deploy/argocd-repo-server --tail=100
kubectl -n argocd get cm argocd-cm -o yaml | grep -A3 customizations
kubectl get hpa,mutatingwebhookconfigurations` },
        { type: 'code', lang: 'yaml', caption: 'Prevention in one place: a CI workflow for the config repo that runs the checks from Labs 1 to 4 on every PR. The steps use only commands shown in the labs. This workflow file was not run on a CI service; the individual commands were run locally.', source: r`name: config-checks
on: pull_request
jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Helm lint and render twice
        run: |
          helm lint charts/payments -f values/prod.yaml
          helm template payments charts/payments -f values/prod.yaml > /tmp/r1.yaml
          helm template payments charts/payments -f values/prod.yaml > /tmp/r2.yaml
          diff /tmp/r1.yaml /tmp/r2.yaml
      - name: Build every overlay
        run: |
          for d in apps/*/overlays/*; do kustomize build "$d" > /dev/null; done
      - name: Lint Argo manifests
        run: python3 -I argo-lint.py argo
      - name: Promotion gate
        run: ./promote-check.sh` },
        { type: 'p', text: "Where to go next. This guide stops at the edge of one cluster and one team. Multi-tenancy (AppProjects, RBAC, SSO), Flux in depth, Argo CD high availability and sharding, signing and admission policy for images, and multi-cluster fleet management each deserve their own study, starting from the sources below. If you do one thing after the labs, rehearse a full rebuild of a scratch cluster from Git and time it." },
      ],
    },
  ],
  sources: [
    { title: 'Argo CD: Sync phases and waves', url: 'https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/', note: 'Read for hook phases, default wave 0, negative waves, combined ordering (phase, wave, kind, name) and hook delete policies. Retrieved through the Context7 documentation index, not browsed directly.' },
    { title: 'Argo CD: Sync options', url: 'https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/', note: 'Used for Prune=false, Prune=confirm, Delete=false and RespectIgnoreDifferences. Retrieved through the Context7 documentation index.' },
    { title: 'Argo CD: Automated sync policy', url: 'https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/', note: 'Used for automated sync semantics (one attempt per commit and parameters, self-heal timeout 5 seconds, reconciliation 120 seconds plus jitter). Retrieved through the Context7 documentation index.' },
    { title: 'Argo CD: Application deletion and finalizers', url: 'https://argo-cd.readthedocs.io/en/stable/user-guide/app_deletion/', note: 'Used for the resources-finalizer, foreground versus background cascading deletion and app-of-apps cascading deletion. Retrieved through the Context7 documentation index.' },
    { title: 'Argo CD: ApplicationSet, controlling resource modification', url: 'https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Controlling-Resource-Modification/', note: 'Used for applicationsSync policies and preserveResourcesOnDeletion. Retrieved through the Context7 documentation index.' },
    { title: 'Argo CD: Helm user guide', url: 'https://argo-cd.readthedocs.io/en/stable/user-guide/helm/', note: 'Source for the statement that Argo CD only uses helm template to inflate charts and handles the lifecycle itself. Retrieved through the Context7 documentation index.' },
    { title: 'Argo CD: Resource health and custom Lua checks', url: 'https://argo-cd.readthedocs.io/en/stable/operator-manual/health/', note: 'Used for the resource.customizations.health.<group>_<kind> form. Retrieved through the Context7 documentation index.' },
    { title: 'Argo Rollouts: Analysis', url: 'https://github.com/argoproj/argo-rollouts/blob/master/docs/features/analysis.md', note: 'Used for the AnalysisTemplate with a Prometheus provider, successCondition and failureLimit. Canary step semantics come from the Rollouts spec pages in the same index. Retrieved through the Context7 documentation index.' },
    { title: 'Local tool runs: Helm 3.15.4, Kustomize 5.6.0, Python 3.12, git', note: 'All real output blocks in Labs 1 to 4 and in the Helm, Kustomize, promotion and simulation sections were produced by running the commands shown in a scratch directory. Not verified against upstream docs in this guide: Flux behaviour, Sealed Secrets, SOPS and ESO details, Argo CD Image Updater, the ESO apiVersion note, the Helm 4 flag rename, and the 256 KiB annotation limit explanation.' },
  ],
}
