import type { Guide } from '../guide-schema'

// §{ stands for a dollar-brace in code samples, so Backstage-style expressions survive the template literal.
const r = (s: TemplateStringsArray): string => (s.raw[0] ?? '').split('§{').join('${')

export const guide: Guide = {
  slug: 'platform-eng',
  intro:
    "An internal developer platform is the set of paved roads a company builds so its product teams stop re-solving the same infrastructure problems: how to start a service, how to ship it, who owns it, how to get a database, how to know it is healthy. This guide teaches the idea from the ground up and then makes you build the two pieces that carry most of the value, a template generator and a service catalog, on your laptop with Python and nothing else. You will learn why platforms fail as products before they fail as software, what a golden path and an escape hatch really are, how scaffolder templates and a catalog work underneath, how self-service infrastructure is wired through Terraform and Crossplane, how guardrails and quotas keep forty teams on three clusters from hurting each other, how preview environments and cluster upgrades go wrong, and how to measure and say no. Every concept section ends in code with its output, and three labs make you build, break and repair the tooling. It does not cover running Backstage itself in production, a full Crossplane install, or vendor portal comparisons beyond the trade-offs; the sources point to where to go next.",
  readingMinutes: 80,
  sections: [
    {
      id: 'what-a-platform-is',
      title: 'What an internal platform is, and why it is a product',
      blocks: [
        { type: 'p', text: "Every company with more than a handful of teams hits the same wall. Each team needs a repo layout, a build pipeline, a container image, a deployment, dashboards, alerts, a database and a way to find out who to page. If every team solves these alone, you get forty slightly different pipelines, three ways to rotate a secret and a security fix that takes a quarter to roll out. An **internal developer platform** (IDP) is the answer: a small team builds the common parts once, as self-service capabilities, and product teams consume them. The goal is to cut the cognitive load of the people writing business logic, not to centralise control." },
        { type: 'p', text: "The mistake that sinks most platforms is treating them as infrastructure projects. A deploy tool can be technically excellent and still be used by two teams out of forty, because developers can route around it. They have a script, a colleague who knows the cloud console, or a competing tool they already trust. So a platform is judged like a product with captive but unwilling customers: it must be clearly easier than the alternative, and you only learn whether it is by measuring adoption and talking to the people who left. The CNCF Platforms white paper says the same thing in its own words: manage the platform as a product, build adoption through engagement and not top-down mandates, and gather feedback continuously." },
        { type: 'p', text: "Most platforms are built from four layers, and it helps to know which one you are looking at when someone says 'we need a portal'. The portal (Backstage, Port, Cortex or your own page) is only the front door. Behind it sit the golden paths (templates plus the shared pipelines they call), the catalog (who owns what), and the automation that provisions infrastructure. Put the value behind the door and keep the data in git, so the front door is replaceable." },
        {
          type: 'code',
          lang: 'text',
          caption: 'The four layers. The portal and the catalog are views; the templates and the automation are where the work happens. Everything on the right of the arrow lives in git.',
          source: r`  developer
     |
     v
  +------------------------------------------+
  |  PORTAL / CLI   (front door, swappable)  |
  +------------------------------------------+
     |  create service      |  find owner       |  get a database
     v                      v                   v
  +-------------+     +-------------+     +------------------+
  | GOLDEN PATH |     |  CATALOG    |     | INFRA AUTOMATION |
  | templates + |     |  entities,  |     | Terraform PRs or |
  | shared CI   |     |  owners,    |     | Crossplane       |
  +-------------+     |  relations  |     +------------------+
        |             +-------------+              |
        +---------------> git  <-------------------+
             (catalog-info.yaml, modules, pipelines)`,
        },
        { type: 'p', text: "Build or buy the front door is a capacity question first. Backstage is an open-source framework: you assemble, host and upgrade a TypeScript app and write plugins for anything specific, which buys flexibility and no per-seat fee at the price of a standing maintenance team. Commercial portals such as Port or Cortex are hosted products that reach a useful catalog, scorecards and self-service actions sooner, within their data model and extension points; their features move quickly, so check current capabilities. With two or three platform engineers I'd lean to buying or running a time-boxed proof of concept on both, and keep catalog-info.yaml and the infrastructure code in git so a wrong call is cheap to reverse." },
        {
          type: 'terms',
          items: [
            { term: 'Internal developer platform (IDP)', meaning: 'The set of self-service capabilities, defaults and documentation that a platform team provides to product teams: templates, pipelines, a catalog, infrastructure requests.' },
            { term: 'Golden path', meaning: 'An opinionated, supported way to do a common task, such as creating and deploying a service, with the defaults already chosen. Following it is optional; the platform team keeps it working.' },
            { term: 'Escape hatch', meaning: 'The sanctioned way to deviate from a golden path. The team takes on what the platform no longer supports, and the mandatory guardrails still apply.' },
            { term: 'Software catalog', meaning: 'The system of record for what exists and who owns it: components, APIs, resources, teams and the relations between them.' },
            { term: 'Scaffolder / template', meaning: 'A tool that turns a short form into a new repo from a skeleton, then registers it in the catalog. It only helps at creation time.' },
            { term: 'Guardrail', meaning: 'A control that makes the safe choice the default or the only choice: validation, policy checks, quotas, admission rules.' },
            { term: 'Time to first deploy', meaning: 'Elapsed time from a service being created to its first successful production deploy. The headline experience metric for a platform.' },
          ],
        },
        { type: 'p', text: "Before you build anything, take a baseline. If you cannot say how many services exist, how many have an owner and how many use the shared pipeline, you cannot tell whether the platform improved anything later. The setup below creates a toy company of six repos in different states of adoption. The later sections and labs reuse it, so create it once. Everything lives in a throwaway directory; the Python tools later need `pyyaml` in a virtualenv." },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Run once. The notifier repo has a catalog file but no owner, billing-worker has its own inline pipeline, legacy-reports has nothing. Each is a different adoption failure.',
          source: r`mkdir -p ~/plat-lab && cd ~/plat-lab
python3 -m venv .venv && .venv/bin/pip install -q pyyaml
cat > setup-org.sh <<'EOF'
#!/usr/bin/env bash
# Builds a toy "company": six repos in different states of platform adoption.
set -euo pipefail
mkdir -p org && cd org
SHARED=acme/platform-workflows/.github/workflows/service-ci.yml

shared_ci() {  # $1=repo $2=workflow tag
  mkdir -p "$1/.github/workflows"
  printf 'name: ci\non: [push, pull_request]\njobs:\n  build:\n    uses: %s@%s\n    secrets: inherit\n' "$SHARED" "$2" > "$1/.github/workflows/ci.yml"
}
catalog() {  # $1=repo $2=lifecycle $3=owner-or-empty $4=system
  {
    printf 'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: %s\nspec:\n  type: service\n  lifecycle: %s\n' "$1" "$2"
    [ -n "$3" ] && printf '  owner: group:default/%s\n' "$3"
    printf '  system: %s\n' "$4"
  } > "$1/catalog-info.yaml"
}

shared_ci orders-api v1;   catalog orders-api   production   team-orders   orders
shared_ci payments-api v1; catalog payments-api production   team-payments payments
shared_ci search-api v2;   catalog search-api   experimental team-search   discovery
shared_ci notifier v1;     catalog notifier     production   ""            messaging   # no owner on purpose

mkdir -p billing-worker/.github/workflows
printf 'name: ci\non: [push]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: make test\n' > billing-worker/.github/workflows/ci.yml
mkdir -p legacy-reports   # no CI, no catalog
EOF
bash setup-org.sh

cd org
echo "services:        $(ls | wc -l | tr -d ' ')"
echo "with catalog:    $(ls */catalog-info.yaml | wc -l | tr -d ' ')"
echo "on shared CI:    $(grep -l 'uses: acme/platform-workflows' */.github/workflows/*.yml | wc -l | tr -d ' ')"
echo "missing catalog:"; for d in */; do [ -f §{d}catalog-info.yaml ] || echo "  §{d%/}"; done`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output from the commands above. Four of six services are in the catalog and four use the shared pipeline, but they are not the same four.',
          source: r`services:        6
with catalog:    4
on shared CI:    4
missing catalog:
  billing-worker
  legacy-reports`,
        },
        { type: 'p', text: "Notice what this baseline is and is not. It is cheap, it comes from files you already have, and it gives you numbers to move: catalog coverage is 4 of 6 (67 percent) and shared-pipeline coverage is 4 of 6 (67 percent). It does not tell you why billing-worker has its own pipeline. Maybe it needed a step the shared one lacks. That is a question for a person, and it is the first thing I would do on Monday: go and ask. The numbers tell you where to look; the conversation tells you what to build." },
        { type: 'callout', tone: 'example', title: 'Worked example: why a good deploy tool still fails', text: "A company has 40 product teams and ships a well-built deploy tool. After 18 months, 2 teams use it. Adoption is 2 / 40 = 5 percent. Rolling out a mandate would force the other 38 teams onto it, but it would also remove your only signal: low satisfaction would stop showing up as low adoption and show up as shadow scripts. The better first month is 12 interviews (the 2 adopters, 5 who tried and left, 5 who never looked), one baseline number such as time to first deploy, and one painful workflow made obviously easier than the script people already trust." },
        { type: 'callout', tone: 'practice', title: 'In practice: the CNCF Platforms white paper', text: "The CNCF TAG App Delivery white paper 'Platforms' defines an internal platform as an integrated set of capabilities, lists portals, project templates and self-service APIs as its interfaces, and says to treat the platform as a product with continuous user feedback and engagement instead of top-down mandates. Its suggested measures of success include time to deploy a new service, time for a new user to make a first code change, active users and retention, and the DORA metrics. The numbers and layers in this guide are a small, runnable version of that list." },
      ],
    },
    {
      id: 'golden-paths',
      title: 'Golden paths: supported defaults, thin repos, versioned shared pipelines',
      blocks: [
        { type: 'p', text: "A golden path is a deal. The platform team says: follow our conventions and we will keep the build, the deploy, the base image, the dashboards and the security fixes working for you. The product team gets a running service in an hour instead of a week. The word that matters is **supported**. A template nobody maintains is just a copy-paste source with a nicer name. For a backend service the day-one bundle is a repo from a template, a pipeline that builds, tests and scans, a Dockerfile and deployment manifests, default dashboards and alerts, ownership registered in the catalog and a runbook stub." },
        { type: 'p', text: "The design question that decides whether the path ages well is where the logic lives. If the template copies a 300-line pipeline into every repo, you now have 200 copies, and a security fix is 200 pull requests that some teams will never merge. If the template generates a **thin** pipeline that calls a versioned shared workflow, the logic lives in one repo. The generated file is eight lines and rarely changes. You fix the shared workflow once, release it, and teams pick it up through a tag or an automated bump. I would always start there, and keep anything that is likely to change out of the generated files." },
        { type: 'code', lang: 'yaml', caption: 'The shared workflow, owned by the platform team in acme/platform-workflows. The workflow_call trigger is what makes it callable; callers pass inputs and secrets.', source: r`# .github/workflows/service-ci.yml  (in acme/platform-workflows)
name: service-ci
on:
  workflow_call:
    inputs:
      service:
        type: string
        required: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: make test
      - run: docker build -t §{{ inputs.service }}:§{{ github.sha }} .
      # the platform adds scanning, SBOM and provenance here once, for every caller` },
        { type: 'p', text: "Versioning is the part people skip. Pin callers to a tag such as `@v1` and move that tag only for backward-compatible fixes, so a security patch reaches everyone without a pull request. A breaking change becomes `@v2`, the old major keeps working for a published window (a quarter is common), and a bot opens the upgrade pull request in each repo. GitHub's own documentation says pinning to a commit SHA is the safest option for stability and security, while a tag is convenient and can be moved. For a platform's own shared workflows, inside one organisation, I accept a moving major tag because I control who can push it, and I protect that tag. For third-party actions inside the workflow, pin SHAs." },
        { type: 'p', text: "Every golden path needs an escape hatch, and the hatch needs a record. A team with a real reason (a different language, a custom database) may leave the path. They then own what the platform no longer supports. The mandatory guardrails such as ownership and scanning still apply. I want that deviation written down in the repo, because a popular escape hatch is the best product feedback you will get: it tells you which part of the path to grow. In the lab you build, every generated repo carries a `.platform.yaml` file that says which template and version it came from, or that it left the path and why." },
        { type: 'code', lang: 'yaml', caption: 'Two provenance records. The first is what a template writes; the second is what a team commits when it leaves the path, so the deviation is queryable instead of tribal knowledge.', source: r`# on the path
template: python-service
version: 1.0.0
path: golden

# off the path, explicitly
path: custom
reason: needs GPU build agents the shared workflow does not provide
owner: group:default/team-ml
review_by: 2027-03-31` },
        { type: 'p', text: "With these files in place you can ask the fleet questions in one command. The loop below reads each repo of the toy company and classifies its pipeline. This is the same question a platform dashboard answers, just without the dashboard." },
        { type: 'code', lang: 'bash', caption: 'Classify every repo by pipeline state, run from ~/plat-lab/org.', source: r`for d in */; do f=§{d}.github/workflows/ci.yml
  if [ ! -f $f ]; then echo "§{d%/}: no CI"
  elif grep -q 'uses: acme/platform-workflows' $f; then echo "§{d%/}: shared $(grep -o '@v[0-9]*' $f)"
  else echo "§{d%/}: inline pipeline"; fi
done` },
        { type: 'code', lang: 'text', caption: 'Real output. One repo is a major version ahead of the others (search-api is already on v2), one has a private pipeline, one has none.', source: r`billing-worker: inline pipeline
legacy-reports: no CI
notifier: shared @v1
orders-api: shared @v1
payments-api: shared @v1
search-api: shared @v2` },
        { type: 'callout', tone: 'example', title: 'Worked example: the cost of copying a pipeline 200 times', text: "A template generated 200 services and now a scanner step must change. With copied pipelines it is 200 pull requests. At about 10 minutes each to open, review and merge, that is 200 x 10 = 2,000 minutes, about 33 hours, and the long tail never merges. With the thin caller, the platform edits one file and moves the v1 tag: one change, minutes of work. A breaking v2 still needs 200 bumps, but a bot opens them and a human only reviews a one-line diff: 200 x 2 = 400 minutes, about 6.7 hours spread across teams, and you can see who has not merged from the catalog." },
        { type: 'callout', tone: 'practice', title: 'In practice: reusable workflows on GitHub', text: "GitHub documents reusable workflows as a job-level uses reference of the form owner/repo/.github/workflows/file@ref, where the ref can be a SHA, a tag or a branch, and it recommends the SHA for stability and security. A called workflow must declare the workflow_call trigger. Secrets are passed by name, or with secrets: inherit for workflows in the same organisation or enterprise. A chain of reusable workflows can nest at most ten levels. The same documentation page is the place to check these limits for your plan, since they are version and plan sensitive." },
      ],
    },
    {
      id: 'templates-and-scaffolding',
      title: 'Templates and scaffolding: a form becomes a repo',
      blocks: [
        { type: 'p', text: "A scaffolder turns a short form into a working repository. Strip away the portal and every scaffolder is the same four things: **parameters** (the form, with validation), a **skeleton** (a directory of files with placeholders), **steps** (render the skeleton, create the repo, push, register in the catalog) and **output** (links shown at the end). Backstage's scaffolder expresses this as a `Template` entity. The template author owns the contract: what a developer must type, what they get, and what is decided for them." },
        { type: 'p', text: "Three design rules save a lot of pain. Keep the form short: name, owner and tier cover most services, and every extra field is a decision you pushed onto a new hire. Validate at the boundary: a name pattern in the parameters is cheaper than a failed pipeline an hour later. And render everything before you write anything, so a template bug leaves no half-created repo behind. The generator you build in Lab 1 follows these rules, and its error messages are the user interface of your platform when something is wrong." },
        { type: 'p', text: "The limit of any template is that it acts once. A repo generated last year does not change when the template improves. That is why shared logic belongs in versioned reusable workflows and base images that repos reference, and why the generator should leave a provenance file saying which template and version made each repo. Without it you cannot answer 'which services are on the old path', and without that you cannot migrate them." },
        { type: 'p', text: "Below is a Backstage template for the same python-service path, using the `scaffolder.backstage.io/v1beta3` format shown in the Backstage 1.58 documentation. It contains one deliberate mistake that bites real teams. Step outputs are read by step id with `steps['id'].output.property`; the docs recommend camelCase ids because dashed ids in dot notation can evaluate to NaN, which is also why people reach for bracket notation and then mistype the id. A cheap check in CI catches it before a developer runs the template, so the script after it does that." },
        { type: 'code', lang: 'yaml', caption: 'backstage/template.yaml. The register step reads steps[\'publish-repo\'], but the step above it is declared with id: publish. Backstage-style expressions use a dollar-brace-brace delimiter.', source: r`apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: python-service
  title: Python service
spec:
  owner: group:default/platform-team
  type: service
  parameters:
    - title: Basics
      required: [name, owner]
      properties:
        name:
          type: string
          pattern: '^[a-z][a-z0-9-]{2,30}$'
        owner:
          type: string
          ui:field: OwnerPicker
  steps:
    - id: fetch
      name: Fetch skeleton
      action: fetch:template
      input:
        url: ./skeleton
        values:
          name: §{{ parameters.name }}
          owner: §{{ parameters.owner }}
    - id: publish
      name: Create repository
      action: publish:github
      input:
        repoUrl: github.com?owner=acme&repo=§{{ parameters.name }}
    - id: register
      name: Register in catalog
      action: catalog:register
      input:
        repoContentsUrl: §{{ steps['publish-repo'].output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
  output:
    links:
      - title: Repository
        url: §{{ steps['publish'].output.remoteUrl }}` },
        { type: 'code', lang: 'python', caption: 'lint_template.py. Walks the steps in order, remembers which ids have run, and flags any reference to a step that has not (or to a form field that does not exist).', source: r`"""Catch template mistakes before a developer hits them: references to steps that do not exist."""
import re
import sys

import yaml

REF = re.compile(r"steps(?:\.([A-Za-z0-9_]+)|\[['\"]([^'\"]+)['\"]\])")
PARAM = re.compile(r"parameters\.([A-Za-z0-9_]+)")

template = yaml.safe_load(open(sys.argv[1]))["spec"]
step_ids = [s["id"] for s in template["steps"]]
params = {k for page in template["parameters"] for k in page["properties"]}
problems = []
seen = []
for step in template["steps"]:
    text = yaml.safe_dump(step["input"])
    for dotted, bracketed in REF.findall(text):
        ref = dotted or bracketed
        if ref not in seen:
            problems.append(f"step '{step['id']}' reads steps['{ref}'] which has not run (known so far: {seen})")
    for p in PARAM.findall(text):
        if p not in params:
            problems.append(f"step '{step['id']}' reads parameters.{p} which the form does not define")
    seen.append(step["id"])
print(f"steps: {' -> '.join(step_ids)}")
print("\n".join(problems) or "ok")
sys.exit(1 if problems else 0)` },
        { type: 'code', lang: 'bash', caption: 'Save the YAML above as backstage/template.yaml and the script as lint_template.py in ~/plat-lab, then run it, fix the id and run it again.', source: r`.venv/bin/python lint_template.py backstage/template.yaml; echo "exit=$?"
sed -i.bak "s/publish-repo/publish/" backstage/template.yaml
.venv/bin/python lint_template.py backstage/template.yaml; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output. The first run names the bad reference and what had actually run; after the one-word fix the template passes.', source: r`steps: fetch -> publish -> register
step 'register' reads steps['publish-repo'] which has not run (known so far: ['fetch', 'publish'])
exit=1
steps: fetch -> publish -> register
ok
exit=0` },
        { type: 'p', text: "A template is also an attack surface, because it can create repositories in your GitHub organisation with one click. Give the scaffolder a GitHub App scoped to repository creation instead of a personal token, keep its key in a secret store, review templates through pull requests with CODEOWNERS, and pin the actions and images inside the skeleton. A bad template is a supply-chain bug multiplied across every service it creates." },
        { type: 'callout', tone: 'practice', title: 'In practice: what Backstage documents about templates', text: "The Backstage documentation (stable 1.58 at the time of writing) describes a template as an entity with spec.parameters (JSON Schema forms), spec.steps (a series of actions, each with id, name, action and input) and output links. Built-in actions include fetch:template, fetch:plain, publish:github and catalog:register. Expressions use a Nunjucks subset, and the page advises bracket notation for step ids that contain dashes. Action names and plugin packaging change between Backstage releases, so check the action list of your installed version before copying a template." },
        { type: 'callout', tone: 'example', title: 'Worked example: what the template saves', text: "Assume creating a service by hand takes these steps: copy a repo, rename it in 6 places, write a pipeline, write a Dockerfile, add a dashboard, add alert rules, register an owner. At 15 minutes each that is 7 x 15 = 105 minutes if nothing goes wrong, and the result differs by who did it. The template does it in the time of one form, so the real saving is consistency: every service starts with the same health endpoint, pipeline and owner field. Measure it as time from clicking create to first deploy, not as minutes saved." },
      ],
    },
    {
      id: 'catalog-data-model',
      title: 'The software catalog: entities, owners and relations',
      blocks: [
        { type: 'p', text: "The catalog answers one question during an incident: what is this thing and who owns it. It is also what lets automation act on the right team, for example a bot that needs to know whom to notify about a vulnerable base image. To do that it stores **entities** (typed records), each with an owner, and **relations** between them. The Backstage system model, which most portals copy in spirit, defines Component (a piece of software), API (the boundary between components), Resource (infrastructure a component needs, such as a database), System (a group of components and resources that together expose APIs), Domain (a group of systems) and the organisational kinds User and Group." },
        { type: 'p', text: "Every entity has the same envelope: `apiVersion`, `kind`, `metadata` (name, annotations) and a kind-specific `spec`. For Components, the spec carries `type`, `lifecycle` (the documented well-known values are `experimental`, `production` and `deprecated`) and `owner`. Backstage's documentation says `owner` is an entity reference where a bare name defaults to kind Group in namespace `default`, so `group:default/team-orders` and `team-orders` mean the same group, and that owners are for display and not authorisation. Names in Backstage are 1 to 63 characters from letters, digits and `-_.`. The validator in Lab 2 is stricter (lowercase kebab-case, 3 to 31 characters) because a house rule is cheaper than a debate later; the stricter rule is a choice, not part of the format." },
        { type: 'p', text: "Relations come mostly from fields. `spec.dependsOn` lists the components or resources an entity needs at runtime, and the portal derives the reverse relation (`dependencyOf`) so that when payments-api is on fire you can see who depends on it. `spec.system` makes a component part of a system. Modelling matters more than it looks. If one team owns three microservices that form one product, give them three Components in one System, owned by the team. One Component for all three hides separate lifecycles and APIs; three unrelated Components with a note in the description cannot be queried, so the relationship is lost to every dashboard and bot." },
        { type: 'code', lang: 'yaml', caption: 'A realistic entity set. The Component declares its owner, system and runtime dependencies; the Resource is the database; the Group is the team. Plugins read annotations: the GitHub-style project slug must be in org/repo form.', source: r`apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: orders-api
  description: Accepts and tracks customer orders
  annotations:
    github.com/project-slug: acme/orders-api
spec:
  type: service
  lifecycle: production
  owner: group:default/team-orders
  system: orders
  dependsOn:
    - component:default/payments-api
    - resource:default/orders-db
---
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: orders-db
spec:
  type: database
  owner: group:default/team-orders
  system: orders
---
apiVersion: backstage.io/v1alpha1
kind: Group
metadata:
  name: team-orders
spec:
  type: team
  children: []` },
        { type: 'p', text: "The data lives in the repo next to the code, as `catalog-info.yaml`, so it changes in the same pull request as the service. That choice is what keeps it honest: a service cannot be renamed without the PR showing the catalog diff. The scaffolder creates the file at birth, so new services start at 100 percent coverage, and discovery scans the organisation for the file so existing repos can be ingested without a manual step. Here is the toy company read back as a table. The query is twenty lines of Python because the catalog's core is just files plus an index." },
        { type: 'code', lang: 'python', caption: 'entities.py, run with: .venv/bin/python entities.py org', source: r`"""Read every catalog-info.yaml under a root and print one row per entity."""
import sys
from pathlib import Path

import yaml

rows = []
for file in sorted(Path(sys.argv[1]).glob("*/catalog-info.yaml")):
    e = yaml.safe_load(file.read_text())
    spec = e["spec"]
    rows.append((e["metadata"]["name"], e["kind"], spec.get("lifecycle", "-"), spec.get("owner", "-"), spec.get("system", "-")))

print(f"{'name':14} {'kind':10} {'lifecycle':13} {'owner':28} system")
for row in rows:
    print(f"{row[0]:14} {row[1]:10} {row[2]:13} {row[3]:28} {row[4]}")` },
        { type: 'code', lang: 'text', caption: 'Real output. notifier shows "-" for owner: it is a production service nobody would be paged for. This is the row the validator in the next section turns into a failing build.', source: r`name           kind       lifecycle     owner                        system
notifier       Component  production    -                            messaging
orders-api     Component  production    group:default/team-orders    orders
payments-api   Component  production    group:default/team-payments  payments
search-api     Component  experimental  group:default/team-search    discovery` },
        { type: 'callout', tone: 'practice', title: 'In practice: the Backstage descriptor format', text: "The Backstage descriptor format page requires apiVersion, kind and metadata on every entity, makes metadata.name mandatory, and requires spec.owner for Component, API, Resource, System and Domain. Most kinds use backstage.io/v1alpha1, which signals the format may still change, and Template uses the scaffolder's own version string. TechDocs, which renders markdown from the same repo inside the portal, keeps documentation next to the owner metadata. Treat any alpha format as something your validation layer should wrap, so a format change touches one place." },
        { type: 'callout', tone: 'example', title: 'Worked example: modelling one product of three services', text: "Orders, order-events and order-search are three deployables owned by team-orders. Model them as three Components with system: orders, one Resource for the database, and a System named orders. Now the incident view for orders-api shows its siblings, its database and its on-call, and a vulnerability bot that finds a bad base image in order-search can file the ticket against team-orders by reading spec.owner. With three unrelated Components the bot still works, but the incident view cannot show that the three belong together." },
      ],
    },
    {
      id: 'catalog-freshness',
      title: 'Keeping the catalog true: validation, orphans and coverage',
      blocks: [
        { type: 'p', text: "Every catalog starts accurate and then rots. A team renames, a reorg deletes a group, someone copies a catalog file into a new repo and forgets to change the name. After six months nobody trusts the catalog, so nobody updates it, and you have rebuilt the wiki you were trying to replace. Staleness is the main failure mode, so design against it from the first day instead of cleaning up later." },
        { type: 'p', text: "There are four defences, and you want all four. First, keep the data in the repo and change it by pull request (previous section). Second, make the creation path write it, so coverage of new services is 100 percent without anyone remembering. Third, validate in CI: a malformed or ownerless entity fails the build, which turns an invisible data problem into a visible red check on the PR that caused it. Fourth, run a sweep that checks references against real sources of truth, for example whether the owner group still exists, because those break without anyone touching the file." },
        {
          type: 'table',
          caption: 'Where each kind of rot comes from and what catches it.',
          head: ['Kind of rot', 'How it happens', 'What catches it'],
          rows: [
            ['Missing owner', 'Repo created by hand, file copied or never written', 'CI validation on the repo; coverage report across the org'],
            ['Orphaned owner', 'Team renamed or reorganised, group deleted', 'Scheduled sweep comparing spec.owner to the identity provider groups'],
            ['Wrong lifecycle', 'Service retired but still marked production', 'Sweep against deploy activity; owner confirmation on a schedule'],
            ['Broken relation', 'dependsOn names a component that was renamed', 'Validation that every reference resolves to an existing entity'],
            ['Duplicate names', 'Catalog file copied into a second repo', 'Ingestion rejects a second entity with the same kind and name'],
          ],
        },
        { type: 'p', text: "The validator Lab 2 builds is the core of the first and third defences. It is a pure function from an entity and the set of known groups to a list of problems, so it runs the same in CI, in a pre-commit hook and in the sweep. The check to notice is owner existence: it is validated against `groups.yaml`, which in a real company is generated from the identity provider and not typed by hand. The job and the two commands below use that tool; the output is real, and the files are created in Lab 2." },
        { type: 'code', lang: 'yaml', caption: 'The CI job that makes the check mandatory, here for a central repo that holds one directory per service. A failing exit code from the validator blocks the merge once this job is a required status check.', source: r`name: catalog
on:
  pull_request:
    paths: ['*/catalog-info.yaml']
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install pyyaml
      - run: python catalog.py validate . --groups groups.yaml` },
        { type: 'p', text: "A per-repo variant runs the same function against the one file in the repo; the central form is shown because it matches how the lab lays out its toy company." },
        { type: 'code', lang: 'bash', caption: 'Run after Lab 2 (it needs catalog.py and groups.yaml). The second command simulates a reorg that deleted team-search.', source: r`.venv/bin/python catalog.py validate org; echo "exit=$?"
grep -v -e team-search -e search-oncall groups.yaml > groups-after-reorg.yaml
.venv/bin/python catalog.py validate org --groups groups-after-reorg.yaml; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output. The first run catches the ownerless notifier. After the simulated reorg, search-api also fails, even though nobody touched its file: this is the orphan case that only a sweep finds.', source: r`org/notifier/catalog-info.yaml: spec.owner is missing
1 problem(s)
exit=1
org/notifier/catalog-info.yaml: spec.owner is missing
org/search-api/catalog-info.yaml: spec.owner group:default/team-search is not a known group (reorg leftover?)
2 problem(s)
exit=1` },
        { type: 'callout', tone: 'example', title: 'Worked example: the coverage number you report', text: "In the toy company, 6 repos exist and 4 have a catalog file, so file coverage is 4 / 6 = 67 percent. Only 3 of those 4 pass validation (notifier has no owner), so valid coverage is 3 / 6 = 50 percent. Report the second number. After the simulated reorg it drops to 2 / 6 = 33 percent without a single repo changing. A coverage metric that ignores validity rewards teams for committing an empty file." },
        { type: 'callout', tone: 'practice', title: 'In practice: derive the data, do not retype it', text: "The pattern that holds up is to take team membership and on-call from the system that already owns it, the identity provider and the paging tool, and have the catalog reference group names instead of storing people. Portals such as Backstage have ingestion modules for source hosts and identity sources, but those modules and their package names change between releases, so read the provider docs for the version you run. What matters for this guide is the principle: each fact has one source of truth, and the catalog joins them." },
      ],
    },
    {
      id: 'self-service-infrastructure',
      title: 'Self-service infrastructure: Terraform modules, plan-on-PR and Crossplane',
      blocks: [
        { type: 'p', text: "The ticket queue for databases is the most common thing a platform replaces. There are three levels of replacement, and you move up only when the pain at the current level justifies it. Level one is a curated Terraform module library: versioned modules with safe defaults and a handful of inputs, so a team asks for 'a small Postgres' and gets encryption, backups, tags and deletion protection without being able to turn them off. Level two adds an automation platform (Atlantis, Spacelift, HCP Terraform) so nobody applies from a laptop: a pull request runs plan, posts it, runs policy checks, and apply runs from the platform after approval. Level three is a Kubernetes-native API with Crossplane, where a small custom resource is reconciled continuously into cloud resources." },
        { type: 'p', text: "I'd start at level two with a portal template that opens the pull request. The developer fills in a form and gets a PR containing a six-line module call. The platform team keeps plan review, state and credentials in one place, and you can measure request-to-provisioned lead time from the PR timestamps. Crossplane earns its extra control plane when you specifically need continuous drift correction, per-namespace RBAC on infrastructure requests, and a typed API that flows through the same GitOps pipeline as the app. A second control plane has a real cost in skills, debugging layers and provider gaps, so I would not adopt it just because it is the more modern shape." },
        { type: 'p', text: "The module is where the safety lives, so it is worth seeing one. This module hides instance class, storage, encryption, backup retention and deletion protection behind a `size` input that is validated. The resource is `terraform_data`, which ships with Terraform, so the example plans on a laptop with no cloud account; in real life it would be your database resource. The `prevent_destroy` lifecycle rule is the backstop for the day somebody renames the module call and Terraform decides to replace a stateful resource." },
        { type: 'code', lang: 'hcl', caption: 'tf/modules/postgres/main.tf. Callers choose a size; they cannot choose encryption or turn off backups. terraform_data stands in for the real database resource.', source: r`variable "name" {
  type = string
}

variable "owner_team" {
  type = string
}

variable "size" {
  type        = string
  description = "small | medium | large; the module maps it to instance class and storage"
  validation {
    condition     = contains(["small", "medium", "large"], var.size)
    error_message = "size must be small, medium or large."
  }
}

locals {
  classes = {
    small  = { instance_class = "db.t4g.small", storage_gb = 20 }
    medium = { instance_class = "db.m6g.large", storage_gb = 100 }
    large  = { instance_class = "db.m6g.2xlarge", storage_gb = 500 }
  }
  # Safety settings are not inputs: the caller cannot turn them off.
  config = merge(local.classes[var.size], {
    name                = var.name
    encrypted           = true
    backup_days         = 14
    deletion_protection = true
    tags                = { owner = var.owner_team }
  })
}

# terraform_data stands in for the real aws_db_instance so this runs with no cloud account.
resource "terraform_data" "db" {
  input = local.config
  lifecycle {
    prevent_destroy = true
  }
}

output "config" {
  value = terraform_data.db.output
}` },
        { type: 'code', lang: 'bash', caption: 'What a team commits and what the PR bot runs. Plan only: nothing is created.', source: r`mkdir -p tf/envs/prod && cat > tf/envs/prod/main.tf <<'EOF'
module "orders_db" {
  source     = "../../modules/postgres"
  name       = "orders"
  owner_team = "team-orders"
  size       = "small"
}

output "orders_db" {
  value = module.orders_db.config
}
EOF
cd tf/envs/prod && terraform init -no-color > /dev/null && terraform plan -no-color | sed -n '/will be created/,/Plan:/p'` },
        { type: 'code', lang: 'text', caption: 'Real output (Terraform v1.14.3). The reviewer reads this plan in the PR: one resource, and the safety settings are visibly present.', source: r`  # module.orders_db.terraform_data.db will be created
  + resource "terraform_data" "db" {
      + id     = (known after apply)
      + input  = {
          + backup_days         = 14
          + deletion_protection = true
          + encrypted           = true
          + instance_class      = "db.t4g.small"
          + name                = "orders"
          + storage_gb          = 20
          + tags                = {
              + owner = "team-orders"
            }
        }
      + output = (known after apply)
    }

Plan: 1 to add, 0 to change, 0 to destroy.` },
        { type: 'p', text: "Automation platforms add their own configuration, and it has sharp edges. In Atlantis, `autoplan.when_modified` patterns are relative to the project's `dir`, and a custom value overrides the defaults entirely. A project that lists only `*.tf` therefore never plans when a shared module under `modules/` changes, which is exactly the change that touches sixty databases. The Atlantis repo-level config documentation uses `../modules/**/*.tf` as its own example for this reason." },
        { type: 'code', lang: 'yaml', caption: 'atlantis.yaml. The first when_modified misses module edits; the second reaches the shared module directory from envs/prod/orders (three levels up).', source: r`version: 3
projects:
  - name: orders-prod
    dir: envs/prod/orders
    autoplan:
      enabled: true
      # BUG: only files inside envs/prod/orders trigger a plan
      when_modified: ["*.tf"]
    apply_requirements: [approved, mergeable]

  # fix: the pattern is relative to dir
  # when_modified: ["*.tf", "../../../modules/**/*.tf"]` },
        { type: 'p', text: "Crossplane moves the same idea into Kubernetes. The platform engineer defines an API with a CompositeResourceDefinition (XRD) and a Composition that maps requests to managed resources from a provider. As of the Crossplane v2.5 documentation, the XRD `scope` defaults to `Namespaced`, where the composite resource lives in a namespace and composes resources in that namespace, and claims are tied to the `LegacyCluster` v1-compatibility scope. Older tutorials, including most blog posts, show claims, so check which model your version and your provider use before copying a manifest. Deletion needs thought: by default (`managementPolicies: [\"*\"]`) Crossplane has full control of the external resource, including deleting it when the object is deleted. Listing the policies without `Delete` leaves the cloud resource behind, and you should still keep cloud-side deletion protection and snapshots on, since an orphan is not a backup." },
        { type: 'code', lang: 'yaml', caption: 'Shape of a v2-style XRD and the managed-resource guard. Not run (needs a cluster with Crossplane installed). Check apiVersion and fields against the docs for your Crossplane version.', source: r`apiVersion: apiextensions.crossplane.io/v2
kind: CompositeResourceDefinition
metadata:
  name: postgresqlinstances.platform.example.org
spec:
  group: platform.example.org
  scope: Namespaced
  names:
    kind: PostgreSQLInstance
    plural: postgresqlinstances
  versions:
    - name: v1alpha1
      served: true
      referenceable: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              properties:
                size:
                  type: string
                  enum: [small, medium, large]
---
# on a managed resource inside the Composition: do not delete the real database with the object
spec:
  managementPolicies: ["Observe", "Create", "Update", "LateInitialize"]` },
        { type: 'code', lang: 'bash', caption: 'Break it on purpose: ask for a size the module does not allow. The platform rejects the request at plan time, before any PR reviewer has to notice.', source: r`sed -i.bak 's/"small"/"huge"/' main.tf
terraform plan -no-color | sed -n '1,12p'
mv main.tf.bak main.tf` },
        { type: 'code', lang: 'text', caption: 'Real output. The error names the line the developer wrote and the rule in the module that rejected it.', source: r`Error: Invalid value for variable

  on main.tf line 5, in module "orders_db":
   5:   size       = "huge"
    ├────────────────
    │ var.size is "huge"

size must be small, medium or large.

This was checked by the validation rule at
../../modules/postgres/main.tf:12,3-13.` },
        { type: 'callout', tone: 'example', title: 'Worked example: releasing a breaking module change to 60 databases', text: "Release the new Postgres module as v3.0.0 and leave the 60 callers pinned to v2.3.0, so nothing moves until they choose. Before release, run a plan against a copy of real state and read it for destroy-and-create on the database instance; if a rename is unavoidable, ship a moved block so Terraform updates state instead of replacing the resource. Roll out in batches: 5 non-critical databases, then 55 in groups of about 10, with an automated PR per database and a human reading each plan. Success is 0 unexpected destroys across all 60 plans and a dated end of support for v2." },
        { type: 'callout', tone: 'practice', title: 'In practice: Atlantis and Crossplane documentation', text: "The Atlantis repo-level configuration documentation states that when_modified patterns use dockerignore syntax, are relative to the project dir, apply to autoplan and manual plans, and replace the defaults when customised; apply_requirements supports approved, mergeable and undiverged. The Crossplane documentation (v2.5, labelled latest when read) describes an XRD as the schema for a custom API whose scope defaults to Namespaced, and documents managementPolicies with a default of * and a Delete value that can be left out. Behaviour of providers varies, so confirm deletion semantics with the provider you actually install." },
      ],
    },
    {
      id: 'guardrails-and-tenancy',
      title: 'Guardrails and multi-tenancy: forty teams, three clusters',
      blocks: [
        { type: 'p', text: "Self-service without guardrails is a faster way to cause incidents. Once forty teams can create things on three shared clusters, the platform has to answer: how does one team not starve another, how does a mistake in one namespace not reach into the next, and who pays. The answer is a **tenant bundle**: the platform creates the same set of objects for every team, from code, instead of hand-building each namespace. The bundle holds a namespace with required labels (team, cost centre), RBAC bound to the team's group, a ResourceQuota, a LimitRange with defaults, and a default-deny NetworkPolicy with explicit allows." },
        { type: 'p', text: "Quotas have two behaviours that catch people. First, once a namespace has a quota on `requests.cpu` or memory, every new pod must declare requests for it or be rejected; Kubernetes documents LimitRange defaults as the standard fix, so the bundle must ship both together. Second, a violating create is rejected at admission with HTTP 403 Forbidden, but a Deployment that exceeds the quota is still created and its pods are not, so the failure shows up as a ReplicaSet event and not as an error from `kubectl apply`. During a rolling update the surge pods count against the quota too, so a quota set exactly at current usage blocks every rollout. Leave headroom." },
        { type: 'p', text: "Noisy neighbours are wider than CPU. Requests drive scheduling, limits drive throttling and OOM kills, PriorityClasses decide who is evicted first, and ephemeral storage, inodes and API server request rates are the ones teams forget. A namespace is a convenience boundary, not a security boundary. For untrusted workloads or regulated data use separate node pools with taints, or separate clusters. Cost allocation works only if labels are enforced at admission, because a label that is optional is missing on exactly the workloads you wanted to find." },
        { type: 'code', lang: 'yaml', caption: 'A tenant bundle in one file (what the platform generates per team). The quota and the LimitRange travel together; the NetworkPolicy denies all ingress until a service adds an allow rule.', source: r`apiVersion: v1
kind: Namespace
metadata:
  name: team-a
  labels: { team: team-a, cost-centre: cc-1042 }
---
apiVersion: v1
kind: ResourceQuota
metadata: { name: team-quota, namespace: team-a }
spec:
  hard:
    requests.cpu: "20"
    requests.memory: 64Gi
    limits.memory: 96Gi
    pods: "100"
---
apiVersion: v1
kind: LimitRange
metadata: { name: defaults, namespace: team-a }
spec:
  limits:
    - type: Container
      defaultRequest: { cpu: 100m, memory: 128Mi }
      default: { memory: 256Mi }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny-ingress, namespace: team-a }
spec:
  podSelector: {}
  policyTypes: [Ingress]` },
        { type: 'p', text: "Reviewing forty namespaces by eye does not scale, so encode the review as code. Below is a small manifest linter with three checks, each of which maps to an incident class: a namespace without a cost label, a NetworkPolicy whose `from` uses an empty `namespaceSelector` (which matches every namespace, so the 'same namespace only' rule admits the whole cluster), and a PodDisruptionBudget that allows zero disruptions for a Deployment (the usual reason node drains hang forever). The Kubernetes documentation states that `maxUnavailable: 0` allows no voluntary disruption, and a `minAvailable` equal to the replica count has the same effect. In production you would use an admission controller such as Kyverno or OPA Gatekeeper; the script is the same logic without the cluster, which is why it can run in CI on every PR." },
        { type: 'code', lang: 'python', caption: 'lint_manifests.py. Pure functions over parsed YAML; the PDB check joins the budget to its Deployment by label selector so it can compare against the real replica count.', source: r`#!/usr/bin/env python3
"""Platform guardrails as code: three checks that each map to a real incident class."""
import sys
from pathlib import Path

import yaml

REQUIRED_NS_LABELS = {"team", "cost-centre"}


def load(directory):
    for file in sorted(Path(directory).glob("*.yaml")):
        for doc in yaml.safe_load_all(file.read_text()):
            if doc:
                yield file.name, doc


def selects(selector, labels):
    return all(labels.get(k) == v for k, v in selector.get("matchLabels", {}).items())


def check(docs):
    deployments = [d for _, d in docs if d["kind"] == "Deployment"]
    for file, doc in docs:
        name = doc["metadata"]["name"]
        spec = doc.get("spec", {})
        if doc["kind"] == "Namespace":
            missing = REQUIRED_NS_LABELS - set(doc["metadata"].get("labels", {}))
            if missing:
                yield file, f"Namespace/{name}: missing labels {sorted(missing)} (cost allocation breaks)"
        if doc["kind"] == "NetworkPolicy":
            for rule in spec.get("ingress", []):
                for peer in rule.get("from", []):
                    if peer.get("namespaceSelector") == {}:
                        yield file, f"NetworkPolicy/{name}: empty namespaceSelector admits every namespace"
        if doc["kind"] == "PodDisruptionBudget":
            for dep in deployments:
                labels = dep["spec"]["template"]["metadata"]["labels"]
                if dep["metadata"]["namespace"] == doc["metadata"]["namespace"] and selects(spec["selector"], labels):
                    replicas = dep["spec"]["replicas"]
                    if spec.get("minAvailable", 0) >= replicas or spec.get("maxUnavailable") == 0:
                        yield file, f"PDB/{name}: allows 0 disruptions with {replicas} replicas, node drains will hang"


def main():
    docs = list(load(sys.argv[1]))
    findings = list(check(docs))
    for file, message in findings:
        print(f"{file}: {message}")
    print(f"{len(findings)} finding(s) in {len(docs)} objects")
    sys.exit(1 if findings else 0)


if __name__ == "__main__":
    main()` },
        { type: 'code', lang: 'bash', caption: 'Create a team manifest that contains the three classic mistakes, lint it, apply the three fixes, lint again. Nothing touches a cluster.', source: r`mkdir -p manifests && cat > manifests/team-a.yaml <<'EOF'
apiVersion: v1
kind: Namespace
metadata:
  name: team-a
  labels:
    team: team-a
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-same-namespace
  namespace: team-a
spec:
  podSelector: {}
  policyTypes: [Ingress]
  ingress:
    - from:
        - namespaceSelector: {}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders
  namespace: team-a
spec:
  replicas: 3
  selector:
    matchLabels:
      app: orders
  template:
    metadata:
      labels:
        app: orders
    spec:
      containers:
        - name: orders
          image: registry.example.com/orders:1.4.2
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: orders
  namespace: team-a
spec:
  minAvailable: 3
  selector:
    matchLabels:
      app: orders
EOF
.venv/bin/python lint_manifests.py manifests; echo "exit=$?"
python3 -c "import pathlib;p=pathlib.Path('manifests/team-a.yaml');t=p.read_text().replace('    team: team-a\n','    team: team-a\n    cost-centre: cc-1042\n').replace('- namespaceSelector: {}','- podSelector: {}').replace('minAvailable: 3','maxUnavailable: 1');p.write_text(t)"
.venv/bin/python lint_manifests.py manifests; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: 'Real output. Three findings, one per mistake, then a clean run after the fixes (empty podSelector in a from rule means pods of the policy namespace only).', source: r`team-a.yaml: Namespace/team-a: missing labels ['cost-centre'] (cost allocation breaks)
team-a.yaml: NetworkPolicy/allow-same-namespace: empty namespaceSelector admits every namespace
team-a.yaml: PDB/orders: allows 0 disruptions with 3 replicas, node drains will hang
3 finding(s) in 4 objects
exit=1
0 finding(s) in 4 objects
exit=0` },
        { type: 'callout', tone: 'example', title: 'Worked example: sizing a quota so rollouts do not block', text: "A team runs 10 replicas of a service requesting 500m CPU each: steady state is 10 x 0.5 = 5 CPU. The Deployment rolls with maxSurge 25 percent, which rounds up to 3 extra pods, so during an update it needs (10 + 3) x 0.5 = 6.5 CPU. A quota of exactly 5 CPU blocks the very first surge pod, and the rollout stalls with forbidden events on the ReplicaSet. A quota of 8 CPU leaves 1.5 CPU of headroom for the surge. The bundle's quota should be sized from observed requests plus rollout surge plus margin, then reviewed quarterly." },
        { type: 'callout', tone: 'practice', title: 'In practice: what the Kubernetes docs say', text: "The Kubernetes ResourceQuota documentation says quotas apply only in namespaces that contain one, do not affect resources that already exist, reject violating creates with HTTP 403 Forbidden naming the violated constraint, and require pods to set requests or limits for any quota-tracked cpu or memory resource, with a LimitRange as the way to supply defaults. It also says a Deployment that exceeds quota is still created while its pods are not. The PodDisruptionBudget page documents maxUnavailable: 0 as blocking voluntary evictions until the budget is removed, which is the right setting for a single-instance stateful app and the wrong default for a replicated stateless one." },
      ],
    },
    {
      id: 'previews-and-upgrades',
      title: 'Preview environments and cluster upgrades: the two chores that leak',
      blocks: [
        { type: 'p', text: "Two platform chores look easy in a demo and hurt in year two. A **preview environment** per pull request lets a reviewer click through a change before merge: CI builds an image tagged with the commit SHA, deploys it to a namespace named after the PR, and posts the URL. The loop is simple; the hard parts are dependencies (a database that is seeded, never production data), cost, security, and cleanup. Cleanup is where these systems leak money: a missed webhook leaves an environment running forever, so teardown on close is paired with a TTL reaper that deletes anything whose PR is closed or that is old and idle." },
        { type: 'p', text: "The security model needs more care than the plumbing. A pull request is untrusted input that now runs on your infrastructure. GitHub's secure-use guidance warns that privileged triggers such as `pull_request_target` combined with checking out the pull request's code expose secrets, and says such workflows must not explicitly check out untrusted code. So for fork PRs, either skip previews or require a maintainer to apply a label after reading the diff. Give each preview its own namespace with default-deny networking, a quota and a service account with no cluster permissions, use short-lived scoped credentials for the deploy job, and put the URLs behind SSO because they show unreleased features." },
        { type: 'code', lang: 'yaml', caption: 'The preview workflow. The types list is the part people get wrong: without closed in it, the teardown job can never run and namespaces pile up after merge.', source: r`name: preview
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]
env:
  PR: §{{ github.event.number }}
jobs:
  deploy:
    if: github.event.action != 'closed'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: helm upgrade --install app-$PR ./chart --namespace pr-$PR --create-namespace
  teardown:
    if: github.event.action == 'closed'
    runs-on: ubuntu-latest
    steps:
      - run: kubectl delete namespace pr-$PR --ignore-not-found` },
        { type: 'p', text: "The reaper is the backstop. Its decision logic is a pure function of the namespace's age, its last commit and the set of open PRs, so you can test it without a cluster. Below, the clock is fixed so the output is reproducible. A namespace is deleted if its PR is no longer open, or if it is older than three days and has had no commit for a day." },
        { type: 'code', lang: 'python', caption: 'reaper.py. In production the namespace list comes from kubectl and the open PRs from the GitHub API; here both are a JSON file.', source: r`# reaper.py
"""Preview-environment reaper: print what a TTL sweep would delete. Pure function, no cluster needed."""
import json
import sys

NOW = 1_760_000_000
DAY = 86400
MAX_AGE = 3 * DAY
MAX_IDLE = 1 * DAY


def stale(ns, open_prs):
    age = NOW - ns["created"]
    idle = NOW - ns["last_commit"]
    if ns["pr"] not in open_prs:
        return "PR closed or merged, teardown was missed"
    if age > MAX_AGE and idle > MAX_IDLE:
        return f"older than {MAX_AGE // DAY}d and idle {idle // 3600}h"
    return None


previews = json.load(open(sys.argv[1]))
open_prs = set(previews["open_prs"])
for ns in previews["namespaces"]:
    reason = stale(ns, open_prs)
    print(f"{'DELETE' if reason else 'keep  '} pr-{ns['pr']:<4} {reason or 'active'}")` },
        { type: 'code', lang: 'bash', caption: 'The input file, then the run.', source: r`cat > previews.json <<'EOF'
{
  "open_prs": [101, 102, 104],
  "namespaces": [
    {"pr": 101, "created": 1759900000, "last_commit": 1759990000},
    {"pr": 102, "created": 1759500000, "last_commit": 1759600000},
    {"pr": 103, "created": 1759950000, "last_commit": 1759960000},
    {"pr": 104, "created": 1759400000, "last_commit": 1759995000}
  ]
}
EOF
python3 reaper.py previews.json` },
        { type: 'code', lang: 'text', caption: 'Real output of: python3 reaper.py previews.json. pr-102 is open but stale (111 hours idle, about 5.8 days old), pr-103 was merged and its teardown never ran, pr-104 is old but still being committed to, so it stays.', source: r`keep   pr-101  active
DELETE pr-102  older than 3d and idle 111h
DELETE pr-103  PR closed or merged, teardown was missed
keep   pr-104  active` },
        { type: 'p', text: "Cluster upgrades are the other chore. Kubernetes ships a minor release every few months, skipping minors is unsupported, and falling two or three behind turns a routine job into a catch-up under a support deadline. So the platform runs a cadence: one minor at a time, rehearsed on dev, then staging, then a low-risk production cluster, then the rest in batches. The order inside one cluster matters because kubelets must not be newer than the API server: scan for removed APIs first, upgrade the control plane, then the add-ons that must match (CNI, CoreDNS, ingress, autoscaler), then replace node groups. Replacing a node group instead of patching in place makes rollback a matter of scaling the old group back up. The control plane usually cannot be rolled back, so the canary clusters are the safety net." },
        { type: 'code', lang: 'bash', caption: 'The pre-flight and the drain, as run on a real cluster. Not run here: pluto and kubent are separate tools you install, and drain needs a live node. The PDB lint from the previous section catches the usual reason a drain hangs.', source: r`# 1. Find manifests and live objects that use APIs removed in the target version
pluto detect-files -d ./manifests --target-versions k8s=v1.31.0
pluto detect-all-in-cluster --target-versions k8s=v1.31.0

# 2. After control plane and add-ons: move workloads off one old node at a time
kubectl cordon <node>
kubectl drain <node> --ignore-daemonsets --delete-emptydir-data --timeout=10m
# a hang here almost always means a PodDisruptionBudget allowing zero disruptions` },
        { type: 'callout', tone: 'example', title: 'Worked example: what a forgotten preview costs', text: "Assume a preview namespace requests 2 CPU and 4 GiB and costs about 0.10 dollars per hour (an assumed blended rate, not a quote). Left running for a month that is 0.10 x 24 x 30 = 72 dollars. If 15 PRs a week miss teardown and nothing reaps them, after 8 weeks there are 120 stray namespaces costing 120 x 72 = 8,640 dollars a month, plus quota pressure on the cluster. A reaper that runs every hour and deletes after 3 days bounds the waste to the PRs from the last 3 days." },
        { type: 'callout', tone: 'practice', title: 'In practice: GitHub secure-use guidance', text: "GitHub's secure-use reference for Actions says that workflows using privileged triggers such as pull_request_target must not explicitly check out untrusted code from forks, and recommends workflow_run for privilege separation. It also recommends pinning third-party actions to a full-length commit SHA, with the caveat that you verify the SHA belongs to the action's repository and not a fork. Treat the preview pipeline as the most exposed workflow you own, because it is the one that runs code from people you have not reviewed yet." },
      ],
    },
    {
      id: 'measuring-and-saying-no',
      title: 'Measuring the platform, choosing the roadmap, and saying no',
      blocks: [
        { type: 'p', text: "Leadership will eventually ask whether the platform team is worth its headcount, and the honest answer comes from a small set of numbers at three levels. For delivery outcomes, use the DORA metrics. The dora.dev guide currently lists five: change lead time, deployment frequency and failed deployment recovery time (throughput), and change fail rate and deployment rework rate (instability). Older material uses four metrics with the name MTTR for recovery, so state which set your company follows. For the platform's own experience, the headline is **time to first deploy**, plus adoption (the share of services on the golden path) and a short quarterly developer survey for the why. Never rank teams by DORA numbers; they are for spotting trends in a system, they differ wildly between a mobile app and a payments core, and they get gamed the moment they become targets." },
        { type: 'p', text: "Define the metric precisely or it will mean three things. Time to first deploy runs from the scaffolder run (the repo creation event) to the first successful production deploy of that service, reported as median and 90th percentile. The p90 matters because a few teams stuck for weeks are where the real problems are. Join the scaffolder's start event to the deploy system's first success through the catalog entity name, record intermediate milestones (first green CI, first staging deploy) so you can see where the time goes, and segment by template version so you can tell whether a change helped. Lab 3 computes it from event files. In a warehouse it is one query." },
        { type: 'code', lang: 'sql', caption: 'Median and p90 hours to first production deploy per template version (Postgres). A failed deploy does not count as the first deploy, which is what the status filter is for. Not run here; the Python in Lab 3 does the same on files.', source: r`SELECT template_version,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY hours) AS p50_hours,
       percentile_cont(0.9) WITHIN GROUP (ORDER BY hours) AS p90_hours
FROM (
  SELECT s.template_version,
         EXTRACT(EPOCH FROM (MIN(d.deployed_at) - s.created_at)) / 3600 AS hours
  FROM scaffolded_services s
  JOIN deploys d ON d.service = s.service AND d.env = 'prod' AND d.status = 'success'
  GROUP BY s.service, s.template_version, s.created_at
) t
GROUP BY template_version;` },
        { type: 'p', text: "Pair every speed metric with a stability one. If deployment frequency doubles and change fail rate rises, the answer is not to celebrate and not to throttle: look at whether tests, canaries and rollback support kept pace, and fix the guardrails the golden path is missing. And measure the platform's own reliability, such as CI availability and pipeline duration, because an unreliable platform erodes trust faster than a missing feature." },
        { type: 'p', text: "Roadmaps are where platform teams get pulled apart. A senior engineer asks for Elixir support next quarter; one team, two services. Every supported path commits you to patching, upgrading and answering questions indefinitely, so the answer is a transparent partial yes. Give them the language-independent layers today (container pipeline, catalog entry, OpenTelemetry, manifests) through the escape hatch, help wire it once, and publish the criteria that would promote Elixir to a supported path, for example three or more teams or a named strategic reason. Write down the decision and what you are doing instead, and revisit it quarterly. To keep the 'no' honest, score requests with numbers instead of volume. The scorer below is crude on purpose: reach times frequency times pain, divided by effort." },
        { type: 'code', lang: 'python', caption: 'prioritise.py. The inputs come from tickets, usage data and interviews; the point is that the ranking is arguable on its inputs instead of on seniority.', source: r`"""Rank platform requests by reach x frequency x pain / effort so 'no' has numbers behind it."""
requests = [
    # name, teams affected, uses per month per team, pain 1-5, effort in engineer-weeks
    ("Elixir golden path", 1, 4, 3, 8),
    ("Faster CI cache", 38, 600, 3, 3),
    ("Self-service database", 22, 2, 5, 6),
    ("Dark-mode portal", 40, 20, 1, 2),
]
scored = sorted(requests, key=lambda r: r[1] * r[2] * r[3] / r[4], reverse=True)
for name, teams, freq, pain, effort in scored:
    print(f"{teams * freq * pain / effort:>9.0f}  {name:<22} reach={teams} freq={freq} pain={pain} effort={effort}w")` },
        { type: 'code', lang: 'text', caption: 'Real output. The ranking is only as good as its inputs, and the formula under-weights rare, painful requests: self-service databases are used twice a month per team but each use is a multi-day ticket. Read the numbers as a conversation starter, then adjust pain for what a wait costs.', source: r`    22800  Faster CI cache        reach=38 freq=600 pain=3 effort=3w
      400  Dark-mode portal       reach=40 freq=20 pain=1 effort=2w
       37  Self-service database  reach=22 freq=2 pain=5 effort=6w
        2  Elixir golden path     reach=1 freq=4 pain=3 effort=8w` },
        { type: 'callout', tone: 'example', title: 'Worked example: reading a p90', text: "Ten services reach production after 19, 26, 28, 30, 33, 41, 52, 60, 75 and 120 hours. The median is the mean of the 5th and 6th values: (33 + 41) / 2 = 37 hours. The 90th percentile sits at position (10 - 1) x 0.9 = 8.1 in the zero-indexed sorted list, so it is the 9th value (75) plus 0.1 of the gap to the 10th: 75 + 0.1 x (120 - 75) = 79.5 hours. The median says the typical team is fine-ish; the p90 says one team in ten waits more than three days, and that team is the one to sit next to." },
        { type: 'callout', tone: 'practice', title: 'In practice: DORA and the CNCF white paper', text: "The DORA guide at dora.dev groups delivery performance into throughput (change lead time, deployment frequency, failed deployment recovery time) and instability (change fail rate, deployment rework rate), noting that failed deployment recovery time replaced mean time to restore. The CNCF Platforms white paper adds platform-specific measures: time to deploy a new service, time for a new user to make a first code change, active users and retention, and user satisfaction. Neither source gives you targets; they give you vocabulary, and your own baseline gives you the target." },
      ],
    },
    {
      id: 'lab-1-template-generator',
      title: "Lab 1: Build a template generator",
      blocks: [
        { type: 'p', text: "Goal: build the golden-path generator that every later section assumed. It takes a short list of parameters, validates them, renders a skeleton into a new repo, and records which template and version made it. You will see a valid run create a service in one command, then watch two kinds of bad input fail loudly with nothing half-created." },
        { type: 'callout', tone: 'practice', title: "Lab 1 at a glance", text: "About 25 minutes. Needs Python 3.12 and the ~/plat-lab virtualenv with pyyaml from the first section. No Docker, no cloud account. Everything is written into ~/plat-lab and removed in the cleanup step." },
        { type: 'list', ordered: true, items: ["Create the template: a template.yaml (parameters, constants, which files the platform owns) and a skeleton directory of files with placeholders, using the first code block.","Save the generator as scaffold.py, using the second code block. Read the render and write order before you run it.","Generate three services with the commands in the third block and look at the file listing and the provenance file.","Run the Break it on purpose block: a bad name, an unknown parameter, and a typo inside the skeleton. Note which of them leaves files on disk.","Run the cleanup block."] },
        { type: 'code', lang: 'bash', caption: "Step 1. The template. Placeholders use double braces; constants are values the platform controls (the shared workflow tag and base image), so teams do not get to choose them.", source: r`cd ~/plat-lab
mkdir -p templates/python-service/skeleton/app templates/python-service/skeleton/.github/workflows

cat > templates/python-service/template.yaml <<'EOF'
name: python-service
version: 1.0.0
constants:
  workflow_version: v1
  python_image: python:3.12-slim
managed:
  - .github/workflows/ci.yml
  - Dockerfile
parameters:
  name:
    pattern: '[a-z][a-z0-9-]{2,30}'
  owner:
    pattern: 'team-[a-z]+'
  tier:
    enum: ['1', '2', '3']
    default: '3'
  system:
    pattern: '[a-z][a-z0-9-]{2,30}'
    default: misc
EOF

cat > templates/python-service/skeleton/app/main.py <<'EOF'
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status = 200 if self.path in ("/", "/healthz") else 404
        self.send_response(status)
        self.end_headers()
        self.wfile.write(b"{{ name }} ok\n")


if __name__ == "__main__":
    HTTPServer(("", 8080), Handler).serve_forever()
EOF

cat > templates/python-service/skeleton/Dockerfile <<'EOF'
FROM {{ python_image }}
WORKDIR /srv
COPY app ./app
USER 10001
CMD ["python", "app/main.py"]
EOF

cat > templates/python-service/skeleton/.github/workflows/ci.yml <<'EOF'
name: ci
on: [push, pull_request]
jobs:
  build:
    uses: acme/platform-workflows/.github/workflows/service-ci.yml@{{ workflow_version }}
    with:
      service: {{ name }}
    secrets: inherit
EOF

cat > templates/python-service/skeleton/catalog-info.yaml <<'EOF'
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: {{ name }}
  annotations:
    github.com/project-slug: acme/{{ name }}
spec:
  type: service
  lifecycle: experimental
  owner: group:default/{{ owner }}
  system: {{ system }}
EOF

cat > templates/python-service/skeleton/README.md <<'EOF'
# {{ name }}

Owned by {{ owner }}, tier {{ tier }}. Generated from the python-service golden path.
Runbook: see RUNBOOK.md.
EOF

cat > templates/python-service/skeleton/RUNBOOK.md <<'EOF'
# {{ name }} runbook

- Health: GET /healthz on port 8080
- Escalation: page {{ owner }}
EOF` },
        { type: 'code', lang: 'python', caption: "Step 2. scaffold.py. validate() checks parameters, render_text() fails on unknown variables instead of printing blanks, and scaffold() renders every file before writing any. The managed hashes in the provenance file are what Lab 3 uses to detect team edits.", source: r`#!/usr/bin/env python3
"""Tiny template generator: validate parameters, render a skeleton, record provenance."""
import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

import yaml

VAR = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")


class TemplateError(Exception):
    pass


def validate(spec, values):
    unknown = set(values) - set(spec["parameters"])
    if unknown:
        raise TemplateError(f"unknown parameters: {sorted(unknown)}")
    clean = {}
    for name, rule in spec["parameters"].items():
        value = values.get(name, rule.get("default"))
        if value is None:
            raise TemplateError(f"parameter '{name}' is required")
        value = str(value)
        if "pattern" in rule and not re.fullmatch(rule["pattern"], value):
            raise TemplateError(f"parameter '{name}'={value!r} must match {rule['pattern']}")
        if "enum" in rule and value not in rule["enum"]:
            raise TemplateError(f"parameter '{name}'={value!r} must be one of {rule['enum']}")
        clean[name] = value
    return clean


def render_text(text, variables, where):
    def substitute(match):
        key = match.group(1)
        if key not in variables:
            raise TemplateError(f"{where}: unknown variable '{key}'")
        return variables[key]

    return VAR.sub(substitute, text)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def render_tree(template_dir, spec, clean):
    variables = {**spec.get("constants", {}), **clean}
    skeleton = template_dir / "skeleton"
    files = {}
    for src in sorted(p for p in skeleton.rglob("*") if p.is_file()):
        rel = str(src.relative_to(skeleton))
        files[rel] = render_text(src.read_text(), variables, rel)
    return files


def scaffold(template_dir, values, out_root, events):
    spec = yaml.safe_load((template_dir / "template.yaml").read_text())
    clean = validate(spec, values)
    target = out_root / clean["name"]
    if target.exists():
        raise TemplateError(f"{target} already exists")
    files = render_tree(template_dir, spec, clean)
    # Everything renders before anything is written, so a bad template never leaves a half-made repo.
    for rel, body in files.items():
        path = target / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)
    provenance = {
        "template": spec["name"],
        "version": spec["version"],
        "path": "golden",
        "managed": {rel: digest(files[rel]) for rel in spec.get("managed", [])},
        "values": clean,
    }
    (target / ".platform.yaml").write_text(yaml.safe_dump(provenance, sort_keys=False))
    with events.open("a") as log:
        event = {"event": "scaffolded", "service": clean["name"], "template_version": spec["version"], "ts": time.time()}
        log.write(json.dumps(event) + "\n")
    return target, len(files)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("template")
    parser.add_argument("--out", default="out")
    parser.add_argument("--events", default="events.jsonl")
    parser.add_argument("--param", "-p", action="append", default=[], metavar="KEY=VALUE")
    args = parser.parse_args()
    values = dict(item.split("=", 1) for item in args.param)
    try:
        target, count = scaffold(Path("templates") / args.template, values, Path(args.out), Path(args.events))
    except TemplateError as err:
        print(f"error: {err}", file=sys.stderr)
        sys.exit(1)
    print(f"created {target} ({count} files from {args.template})")


if __name__ == "__main__":
    main()` },
        { type: 'code', lang: 'bash', caption: "Step 3. Generate services and inspect the result.", source: r`.venv/bin/python scaffold.py python-service -p name=orders-api -p owner=team-orders -p tier=1 -p system=orders
.venv/bin/python scaffold.py python-service -p name=payments-api -p owner=team-payments -p system=payments
.venv/bin/python scaffold.py python-service -p name=search-api -p owner=team-search -p tier=2 -p system=discovery
find out/orders-api -type f | sort
cat out/orders-api/.platform.yaml out/orders-api/.github/workflows/ci.yml
cat events.jsonl | head -1` },
        { type: 'code', lang: 'text', caption: "Expected observation (real output; the ts value and file ordering are machine dependent). Six rendered files plus the provenance file. ci.yml calls the shared workflow at the v1 constant, and the hashes are the SHA-256 prefixes of the managed files as generated.", source: r`created out/orders-api (6 files from python-service)
created out/payments-api (6 files from python-service)
created out/search-api (6 files from python-service)
out/orders-api/.github/workflows/ci.yml
out/orders-api/.platform.yaml
out/orders-api/app/main.py
out/orders-api/catalog-info.yaml
out/orders-api/Dockerfile
out/orders-api/README.md
out/orders-api/RUNBOOK.md
template: python-service
version: 1.0.0
path: golden
managed:
  .github/workflows/ci.yml: b86e334b4a02
  Dockerfile: ad4543a813ba
values:
  name: orders-api
  owner: team-orders
  tier: '1'
  system: orders
name: ci
on: [push, pull_request]
jobs:
  build:
    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
    with:
      service: orders-api
    secrets: inherit
{"event": "scaffolded", "service": "orders-api", "template_version": "1.0.0", "ts": 1797972629.4217322}` },
        { type: 'p', text: "Break it on purpose. A generator is a user interface, and the quality of its failures is most of that interface. Try three bad inputs. The first has a name that breaks the pattern, the second repeats an existing name and passes a parameter the template does not define, the third introduces a typo inside the skeleton, the kind of mistake a template author makes at 5pm." },
        { type: 'code', lang: 'bash', caption: "Break it on purpose. The last command edits RUNBOOK.md in the skeleton and then restores it.", source: r`.venv/bin/python scaffold.py python-service -p name=Orders_API -p owner=team-orders; echo "exit=$?"
.venv/bin/python scaffold.py python-service -p name=orders-api -p owner=team-orders; echo "exit=$?"
.venv/bin/python scaffold.py python-service -p name=ledger -p owner=team-orders -p region=eu; echo "exit=$?"

sed -i.bak 's/{{ owner }}/{{ ownr }}/' templates/python-service/skeleton/RUNBOOK.md
.venv/bin/python scaffold.py python-service -p name=ledger -p owner=team-orders; echo "exit=$?"
ls out
mv templates/python-service/skeleton/RUNBOOK.md.bak templates/python-service/skeleton/RUNBOOK.md` },
        { type: 'code', lang: 'text', caption: "Real output. Each failure names the field and the rule. The skeleton typo is reported with the file and the variable name, and ls shows no ledger directory: nothing was written because rendering finished first.", source: r`error: parameter 'name'='Orders_API' must match [a-z][a-z0-9-]{2,30}
exit=1
error: out/orders-api already exists
exit=1
error: unknown parameters: ['region']
exit=1
error: RUNBOOK.md: unknown variable 'ownr'
exit=1
orders-api
payments-api
search-api` },
        { type: 'p', text: "Why this design: the strict renderer is the important part. A lenient one would have rendered the typo as an empty string and created a repo whose runbook says 'page ' with nobody to page. The failure would appear a month later, in an incident, in someone else's repo, long after the template author moved on. Failing at generation time, with the file name in the message, moves the discovery to the author's own terminal." },
        { type: 'code', lang: 'bash', caption: "Cleanup. Keep out/ and events.jsonl if you plan to go straight on to Lab 2; Labs 2 and 3 reuse them.", source: r`# only when you are finished with all three labs
rm -r out events.jsonl` },
      ],
    },
    {
      id: 'lab-2-service-catalog',
      title: "Lab 2: Build and run a tiny service catalog",
      blocks: [
        { type: 'p', text: "Goal: build the catalog that the earlier sections described. It ingests catalog-info.yaml files, validates them against a list of known groups, builds an index of owners and dependencies, and serves it over HTTP. You will see an ownerless service fail validation, query owners and reverse dependencies with curl, and then watch a service silently disappear from the API after a reorg until you debug it." },
        { type: 'callout', tone: 'practice', title: "Lab 2 at a glance", text: "About 30 minutes. Needs the ~/plat-lab virtualenv and the out/ directory with three services from Lab 1 (re-run Lab 1 steps 1 to 3 if you cleaned up). The server binds to 127.0.0.1:7007 only and is stopped at the end." },
        { type: 'list', ordered: true, items: ["Save groups.yaml (the stand-in for your identity provider) and catalog.py.","Copy the ownerless notifier repo from the toy company into out/, add a dependency to orders-api, and run validate. Expect a failure naming the file.","Remove notifier, validate again, then start the server in the background and query it with curl: the entity list, one entity with its reverse dependencies, an owner view and a missing entity.","Debug this: simulate the reorg by serving with a groups file that no longer contains team-search. Find out why search-api vanished and which command tells you.","Stop the server and clean up."] },
        { type: 'code', lang: 'bash', caption: "Step 1a. The groups file: in production this is generated from the identity provider.", source: r`cat > groups.yaml <<'EOF'
groups:
  - name: team-orders
    oncall: orders-oncall@example.com
  - name: team-payments
    oncall: payments-oncall@example.com
  - name: team-search
    oncall: search-oncall@example.com
EOF` },
        { type: 'code', lang: 'python', caption: "Step 1b. catalog.py. Validation (problems) and indexing (build_index) are separate from serving, so CI can call validate with no server. Invalid entities are excluded from the API; CI is where they get fixed.", source: r`#!/usr/bin/env python3
"""Tiny software catalog: ingest catalog-info.yaml files, validate them, serve a read API."""
import argparse
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import yaml

NAME = re.compile(r"[a-z][a-z0-9-]{2,30}")
KINDS = {"Component", "API", "Resource"}
LIFECYCLES = {"experimental", "production", "deprecated"}
OWNER_PREFIX = "group:default/"


def load_groups(path):
    return {g["name"]: g for g in yaml.safe_load(Path(path).read_text())["groups"]}


def load_entities(root):
    for file in sorted(Path(root).glob("*/catalog-info.yaml")):
        yield file, yaml.safe_load(file.read_text())


def problems(entity, groups):
    meta, spec = entity.get("metadata", {}), entity.get("spec", {})
    found = []
    if entity.get("kind") not in KINDS:
        found.append(f"kind must be one of {sorted(KINDS)}")
    if not NAME.fullmatch(meta.get("name", "")):
        found.append("metadata.name must match " + NAME.pattern)
    if spec.get("lifecycle") not in LIFECYCLES:
        found.append(f"spec.lifecycle must be one of {sorted(LIFECYCLES)}")
    owner = spec.get("owner")
    if not owner:
        found.append("spec.owner is missing")
    elif owner.removeprefix(OWNER_PREFIX) not in groups:
        found.append(f"spec.owner {owner} is not a known group (reorg leftover?)")
    return found


def validate(root, groups):
    failures = 0
    for file, entity in load_entities(root):
        for message in problems(entity, groups):
            print(f"{file}: {message}")
            failures += 1
    print(f"{failures} problem(s)")
    return failures


def build_index(root, groups):
    index = {}
    for _, entity in load_entities(root):
        if problems(entity, groups):
            continue  # invalid entities never reach the API; CI is where they get fixed
        spec = entity["spec"]
        owner = spec["owner"].removeprefix(OWNER_PREFIX)
        index[entity["metadata"]["name"]] = {
            "name": entity["metadata"]["name"],
            "kind": entity["kind"],
            "lifecycle": spec["lifecycle"],
            "system": spec.get("system"),
            "owner": owner,
            "oncall": groups[owner]["oncall"],
            "dependsOn": [d.split("/")[-1] for d in spec.get("dependsOn", [])],
        }
    for item in index.values():
        item["dependents"] = sorted(o["name"] for o in index.values() if item["name"] in o["dependsOn"])
    return index


def make_handler(index):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            parts = [p for p in self.path.split("/") if p]
            body, status = None, 200
            if parts == ["entities"]:
                body = sorted(index)
            elif len(parts) == 2 and parts[0] == "entities" and parts[1] in index:
                body = index[parts[1]]
            elif len(parts) == 2 and parts[0] == "owners":
                body = sorted(n for n, e in index.items() if e["owner"] == parts[1])
            else:
                body, status = {"error": "not found"}, 404
            payload = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *args):
            pass

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["validate", "serve"])
    parser.add_argument("root")
    parser.add_argument("--groups", default="groups.yaml")
    parser.add_argument("--port", type=int, default=7007)
    args = parser.parse_args()
    groups = load_groups(args.groups)
    if args.command == "validate":
        sys.exit(1 if validate(args.root, groups) else 0)
    index = build_index(args.root, groups)
    print(f"serving {len(index)} entities on :{args.port}", flush=True)
    HTTPServer(("127.0.0.1", args.port), make_handler(index)).serve_forever()


if __name__ == "__main__":
    main()` },
        { type: 'code', lang: 'bash', caption: "Steps 2 and 3. Validate with a broken entity present, then fix it and query the running catalog.", source: r`cp -r org/notifier out/notifier
printf '  dependsOn:\n    - component:default/payments-api\n' >> out/orders-api/catalog-info.yaml
.venv/bin/python catalog.py validate out; echo "exit=$?"
rm -r out/notifier
.venv/bin/python catalog.py validate out; echo "exit=$?"

.venv/bin/python catalog.py serve out --port 7007 > serve.log 2>&1 &
CATALOG_PID=$!
sleep 1.5
for u in entities entities/orders-api entities/payments-api owners/team-search entities/nope; do
  echo "GET /$u"; curl -s -w ' [%{http_code}]\n' localhost:7007/$u
done
kill $CATALOG_PID` },
        { type: 'code', lang: 'text', caption: "Expected observation (real output). Validation names the file and the rule and exits 1, then exits 0 once the entity is gone. payments-api lists orders-api under dependents: that reverse edge is computed, nobody wrote it. The last request returns 404 as JSON.", source: r`out/notifier/catalog-info.yaml: spec.owner is missing
1 problem(s)
exit=1
0 problem(s)
exit=0
GET /entities
["orders-api", "payments-api", "search-api"] [200]
GET /entities/orders-api
{"name": "orders-api", "kind": "Component", "lifecycle": "experimental", "system": "orders", "owner": "team-orders", "oncall": "orders-oncall@example.com", "dependsOn": ["payments-api"], "dependents": []} [200]
GET /entities/payments-api
{"name": "payments-api", "kind": "Component", "lifecycle": "experimental", "system": "payments", "owner": "team-payments", "oncall": "payments-oncall@example.com", "dependsOn": [], "dependents": ["orders-api"]} [200]
GET /owners/team-search
["search-api"] [200]
GET /entities/nope
{"error": "not found"} [404]` },
        { type: 'p', text: "Debug this. The platform team deletes the team-search group during a reorg. Nobody touched search-api, but its on-call pages go nowhere and the incident view says the service does not exist. Reproduce it: restart the server against a groups file without team-search, then ask for the service. Work from symptom to cause: the API says 404, the file is still in the repo, so the entity was dropped during indexing. The validator uses the same rules as the indexer, so run it with the same groups file." },
        { type: 'code', lang: 'bash', caption: "Debug this. Three steps: reproduce the symptom, find the cause with the validator, then restore the group.", source: r`grep -v -e team-search -e search-oncall groups.yaml > groups-after-reorg.yaml
.venv/bin/python catalog.py serve out --port 7007 --groups groups-after-reorg.yaml > serve.log 2>&1 &
CATALOG_PID=$!
sleep 1.5
curl -s localhost:7007/entities; echo
curl -s -w ' [%{http_code}]\n' localhost:7007/entities/search-api
kill $CATALOG_PID
.venv/bin/python catalog.py validate out --groups groups-after-reorg.yaml; echo "exit=$?"` },
        { type: 'code', lang: 'text', caption: "Expected observation. search-api is gone from the list and returns 404, and validate names the cause. Fix: restore the group (or move the service to its new owning group in catalog-info.yaml), not the code.", source: r`["orders-api", "payments-api"]
{"error": "not found"} [404]
out/search-api/catalog-info.yaml: spec.owner group:default/team-search is not a known group (reorg leftover?)
1 problem(s)
exit=1` },
        { type: 'p', text: "Notice the design choice this lab exposed. The catalog refuses to serve an entity it cannot trust, which keeps wrong data out but makes a reorg look like an outage. In a real portal you would rather keep serving the stale entity and show a banner, while the validator fails the build. Pick one behaviour on purpose, and write it down." },
        { type: 'code', lang: 'bash', caption: "Cleanup. The server is already stopped. Remove the generated reorg file; keep out/ for Lab 3.", source: r`rm groups-after-reorg.yaml serve.log
pgrep -f "catalog.py serve" || echo "no catalog server running"` },
      ],
    },
    {
      id: 'lab-3-upgrades-and-metrics',
      title: "Lab 3: Roll out a template upgrade and measure time to first deploy",
      blocks: [
        { type: 'p', text: "Goal: the part of the platform job that templates alone cannot do. You release version 2.0.0 of the golden path, find every service still on 1.0.0 from its provenance file, upgrade the ones that are safe, and hold back the one where a team edited a file the platform owns. Then you compute time to first deploy, split by template version, from event files." },
        { type: 'callout', tone: 'practice', title: "Lab 3 at a glance", text: "About 35 minutes. Needs the three generated services in ~/plat-lab/out from Lab 1 (still at version 1.0.0) and the scaffold.py from that lab. Pure Python and files; nothing leaves the directory. The metrics data is synthetic and generated with fixed numbers so your output matches the text." },
        { type: 'list', ordered: true, items: ["Save upgrade.py. It reads each service's .platform.yaml, re-renders the current template and compares the recorded hash of every managed file to the file on disk.","Release template 2.0.0: edit template.yaml so the shared workflow constant is v2 and the base image is python:3.13-slim.","Simulate a team customising a managed file by appending a line to payments-api/Dockerfile, then run upgrade.py as a dry run and read the diffs.","Apply, and run the dry run again to see what remains. Debug this: payments-api is still on 1.0.0. Work out why from the output and resolve it without overwriting the team's edit silently.","Generate the synthetic events, run ttfd.py and read the p50 and p90 per template version."] },
        { type: 'code', lang: 'python', caption: "Step 1. upgrade.py. Only files listed as managed are ever touched, and only when their hash still matches what the template generated. Any conflict blocks the whole service, so a repo never claims a version it only partly has.", source: r`#!/usr/bin/env python3
"""Roll the current template version out to generated services. Dry run unless --apply."""
import argparse
import difflib
import sys
from pathlib import Path

import yaml

from scaffold import digest, render_tree, validate


def plan_upgrade(service_dir, template_dir):
    meta = yaml.safe_load((service_dir / ".platform.yaml").read_text())
    if meta["path"] != "golden":
        return meta, "skipped (escape hatch, owned by the team)", {}
    spec = yaml.safe_load((template_dir / "template.yaml").read_text())
    if spec["version"] == meta["version"]:
        return meta, "up to date", {}
    new_files = render_tree(template_dir, spec, validate(spec, meta["values"]))
    changes = {}
    for rel, recorded in meta["managed"].items():
        current = (service_dir / rel).read_text()
        if digest(current) != recorded:
            changes[rel] = ("conflict", current, current)
        else:
            changes[rel] = ("update", current, new_files[rel])
    return meta, f"{meta['version']} -> {spec['version']}", changes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root")
    parser.add_argument("--template", default="templates/python-service")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    template_dir = Path(args.template)
    version = yaml.safe_load((template_dir / "template.yaml").read_text())["version"]
    for service_dir in sorted(p.parent for p in Path(args.root).glob("*/.platform.yaml")):
        meta, status, changes = plan_upgrade(service_dir, template_dir)
        print(f"{service_dir.name}: {status}")
        for rel, (kind, old, new) in changes.items():
            if kind == "conflict":
                print(f"  CONFLICT {rel}: edited by the team, not touched")
                continue
            for line in difflib.unified_diff(old.splitlines(), new.splitlines(), rel, rel, lineterm="", n=0):
                if not line.startswith(("---", "+++", "@@")):
                    print(f"  {line}")
        blocked = any(kind == "conflict" for kind, _, _ in changes.values())
        # All or nothing per service: a half-upgraded repo that claims the new version hides the drift.
        if args.apply and changes and not blocked:
            for rel, (_, _, new) in changes.items():
                (service_dir / rel).write_text(new)
                meta["managed"][rel] = digest(new)
            meta["version"] = version
            (service_dir / ".platform.yaml").write_text(yaml.safe_dump(meta, sort_keys=False))


if __name__ == "__main__":
    main()` },
        { type: 'code', lang: 'bash', caption: "Steps 2 to 4. Release 2.0.0, simulate a team edit, dry run, apply, dry run again.", source: r`sed -i.bak -e 's/^version: 1.0.0/version: 2.0.0/' -e 's/workflow_version: v1/workflow_version: v2/' -e 's/python:3.12-slim/python:3.13-slim/' templates/python-service/template.yaml
echo '# team tweak: extra step' >> out/payments-api/Dockerfile

echo "== dry run"; .venv/bin/python upgrade.py out
echo "== apply"; .venv/bin/python upgrade.py out --apply > /dev/null
echo "== after apply"; .venv/bin/python upgrade.py out
for f in out/*/.platform.yaml; do echo "$f $(grep '^version' $f)"; done` },
        { type: 'code', lang: 'text', caption: "Expected observation (real output). The dry run shows one-line diffs for the workflow tag and the base image. payments-api gets the workflow change in the diff but its Dockerfile is flagged as a conflict. After apply, orders-api and search-api are current; payments-api is still behind, which is the correct outcome.", source: r`== dry run
orders-api: 1.0.0 -> 2.0.0
  -    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
  +    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v2
  -FROM python:3.12-slim
  +FROM python:3.13-slim
payments-api: 1.0.0 -> 2.0.0
  -    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
  +    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v2
  CONFLICT Dockerfile: edited by the team, not touched
search-api: 1.0.0 -> 2.0.0
  -    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
  +    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v2
  -FROM python:3.12-slim
  +FROM python:3.13-slim
== apply
== after apply
orders-api: up to date
payments-api: 1.0.0 -> 2.0.0
  -    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
  +    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v2
  CONFLICT Dockerfile: edited by the team, not touched
search-api: up to date
out/orders-api/.platform.yaml version: 2.0.0
out/payments-api/.platform.yaml version: 1.0.0
out/search-api/.platform.yaml version: 2.0.0` },
        { type: 'p', text: "Debug this: payments-api is still on 1.0.0 after the apply. Symptom: the tool printed a diff for it and then did nothing. Cause: the Dockerfile is a managed file, the team appended a line, so its hash no longer matches the one recorded at generation time, and the tool refuses to overwrite a file it cannot prove is untouched. Fix options, in order of preference: move the team's change somewhere the platform does not own (a build argument or a file outside the managed list), or have the team revert it, or upgrade by hand and update the recorded hash. Here the team agrees the tweak was not needed, so remove it and re-run." },
        { type: 'code', lang: 'bash', caption: "Resolve the conflict by removing the team edit, then apply again.", source: r`sed -i.bak '/team tweak/d' out/payments-api/Dockerfile && rm out/payments-api/Dockerfile.bak
.venv/bin/python upgrade.py out --apply
.venv/bin/python upgrade.py out
grep -h '^version' out/*/.platform.yaml` },
        { type: 'code', lang: 'text', caption: "Expected observation (real output). Once the file matches its recorded hash again the upgrade goes through, and the fleet converges on 2.0.0.", source: r`orders-api: up to date
payments-api: 1.0.0 -> 2.0.0
  -    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v1
  +    uses: acme/platform-workflows/.github/workflows/service-ci.yml@v2
  -FROM python:3.12-slim
  +FROM python:3.13-slim
search-api: up to date
orders-api: up to date
payments-api: up to date
search-api: up to date
version: 2.0.0
version: 2.0.0
version: 2.0.0` },
        { type: 'p', text: "Now the measurement. A platform that cannot show whether a template change helped is guessing. The two scripts below write synthetic scaffold and deploy events with fixed offsets, then compute hours from scaffold to first successful production deploy per template version. Each service also gets an early failed deploy, which must not count as the first deploy." },
        { type: 'code', lang: 'python', caption: "seed_metrics.py. Synthetic data: ten services per version with fixed hour offsets, so the result is exactly reproducible. It stands in for the scaffolder event log and the deploy system API.", source: r`"""Write synthetic scaffold and deploy events with fixed offsets so the numbers are reproducible."""
import json
from pathlib import Path

BASE = 1_760_000_000
HOURS = {
    "1.0.0": [30, 52, 19, 75, 26, 41, 120, 33, 28, 60],
    "2.0.0": [4, 6, 3, 9, 5, 7, 30, 4, 6, 5],
}
Path("metrics").mkdir(exist_ok=True)
with open("metrics/scaffolded.jsonl", "w") as scaf, open("metrics/deploys.jsonl", "w") as dep:
    n = 0
    for version, hours in HOURS.items():
        for h in hours:
            n += 1
            start = BASE + n * 3600
            scaf.write(json.dumps({"service": f"svc-{n:02d}", "template_version": version, "ts": start}) + "\n")
            dep.write(json.dumps({"service": f"svc-{n:02d}", "env": "prod", "status": "success", "ts": start + h * 3600}) + "\n")
            # an earlier failed deploy must not count as "first deploy"
            dep.write(json.dumps({"service": f"svc-{n:02d}", "env": "prod", "status": "failed", "ts": start + 3600}) + "\n")` },
        { type: 'code', lang: 'python', caption: "ttfd.py. Takes the first successful prod deploy per service, joins it to the scaffold event, and prints p50 and p90 hours using linear interpolation between ranks.", source: r`"""Time to first production deploy per template version: p50 and p90 in hours."""
import json
from collections import defaultdict


def read(path):
    with open(path) as f:
        return [json.loads(line) for line in f]


def percentile(sorted_values, q):
    pos = (len(sorted_values) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(sorted_values) - 1)
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (pos - lo)


first_ok = {}
for d in sorted(read("metrics/deploys.jsonl"), key=lambda d: d["ts"]):
    if d["env"] == "prod" and d["status"] == "success":
        first_ok.setdefault(d["service"], d["ts"])

by_version = defaultdict(list)
for s in read("metrics/scaffolded.jsonl"):
    if s["service"] in first_ok:  # services that never reached prod are tracked separately
        by_version[s["template_version"]].append((first_ok[s["service"]] - s["ts"]) / 3600)

print(f"{'version':8} {'n':>3} {'p50_h':>7} {'p90_h':>7}")
for version, hours in sorted(by_version.items()):
    hours.sort()
    print(f"{version:8} {len(hours):>3} {percentile(hours, 0.5):>7.1f} {percentile(hours, 0.9):>7.1f}")` },
        { type: 'code', lang: 'bash', caption: "Run both.", source: r`.venv/bin/python seed_metrics.py && .venv/bin/python ttfd.py` },
        { type: 'code', lang: 'text', caption: "Expected observation (real output, deterministic because the input is synthetic). The medians are 37.0 and 5.5 hours; the p90 values 79.5 and 11.1 hours are the ones to watch. These numbers show how to read the metric, not a claim about any real platform.", source: r`version    n   p50_h   p90_h
1.0.0     10    37.0    79.5
2.0.0     10     5.5    11.1` },
        { type: 'p', text: "Check the arithmetic once by hand, because a metric you cannot reproduce is one you cannot defend. For 1.0.0 the sorted hours are 19, 26, 28, 30, 33, 41, 52, 60, 75, 120. The median is (33 + 41) / 2 = 37.0. The p90 position is 9 x 0.9 = 8.1, so it is 75 + 0.1 x (120 - 75) = 79.5. Both match the output. If your own numbers ever disagree with the script's, check the failed-deploy filter first." },
        { type: 'code', lang: 'bash', caption: "Cleanup. This removes the whole lab directory, so only run it when you are done with the guide. The first line is a dry listing of what will go.", source: r`ls ~/plat-lab
cd ~ && rm -r ~/plat-lab` },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: "Field troubleshooting: four platform incidents",
      blocks: [
        { type: 'p', text: "These scenarios have the shape real platform pages take: a developer reports a symptom, you run three commands, and the outputs point at a cause. The cluster output below was not captured from a live run; it is labelled 'you should see something like' and follows documented Kubernetes behaviour." },
        { type: 'callout', tone: 'example', title: "Scenario 1: \"my new service is not in the portal\"", text: "Symptom: a team generated a service an hour ago, the repo exists, the portal search finds nothing. First command: run the catalog validator over the repo's catalog-info.yaml. It prints the file and the rule, usually 'spec.owner is not a known group' or a name that breaks the pattern. Second: grep the name across all repos, because a copied catalog file with a duplicate name is rejected at ingestion. Third: check the project-slug annotation is org/repo form, since plugins cannot resolve a bare repo name. Root cause in the usual case: the owner group does not exist, so the indexer drops the entity (exactly Lab 2's Debug this). Fix: correct the owner or create the group. Prevention: the validator as a required check on the repo, and the template offering only existing groups in an owner picker." },
        { type: 'code', lang: 'bash', caption: "The three commands for scenario 1. Names and paths follow the lab layout.", source: r`.venv/bin/python catalog.py validate org                       # which file, which rule
grep -rn "name: orders-api" --include=catalog-info.yaml org    # duplicates across repos
grep -n "project-slug" out/orders-api/catalog-info.yaml        # must be org/repo` },
        { type: 'callout', tone: 'example', title: "Scenario 2: \"the node upgrade has been draining for 40 minutes\"", text: "Symptom: kubectl drain prints 'Cannot evict pod as it would violate the pod's disruption budget' and retries forever, and the maintenance window is closing. First command: list PodDisruptionBudgets with their allowed disruptions. Any row with ALLOWED DISRUPTIONS 0 on a Deployment with several replicas is the blocker. Second: describe that PDB to see the selector and the current healthy count. Third: confirm the replica count of the Deployment it selects. Root cause: minAvailable equal to the replica count (or maxUnavailable: 0) on a replicated stateless service, so no voluntary eviction can ever succeed. Fix: change it to maxUnavailable: 1 through the owning team's PR; do not delete it in the middle of the window unless the owner agrees. Prevention: the PDB check from the guardrails section in CI, which fails the PR that introduces it." },
        { type: 'code', lang: 'bash', caption: "First three commands for scenario 2. Output is what you should see something like, not captured from a run.", source: r`kubectl get pdb -A
kubectl describe pdb orders -n team-a
kubectl get deploy orders -n team-a -o jsonpath='{.spec.replicas}{"\n"}'

# NAMESPACE  NAME    MIN AVAILABLE  MAX UNAVAILABLE  ALLOWED DISRUPTIONS
# team-a     orders  3              N/A              0
# ...
# 3` },
        { type: 'callout', tone: 'example', title: "Scenario 3: \"the rollout hangs after we added a quota\"", text: "Symptom: a Deployment update is stuck with the old pods running, no error from kubectl apply. First command: look at the new ReplicaSet's events, because a Deployment that exceeds quota is created and its pods are not. You should see 'forbidden: exceeded quota' with used, requested and limited values. Second: describe the ResourceQuota to compare used against hard. Third: check whether the pods declare requests, since a compute quota rejects pods without them. Root cause: either the rollout surge pushed requests past the hard limit (6.5 CPU wanted, 5 allowed in the guardrails worked example), or pods lack requests and the namespace has no LimitRange default. Fix: raise the quota with headroom through the quota PR path, or add the LimitRange. Prevention: size quotas from requests plus surge, and ship the LimitRange in the tenant bundle." },
        { type: 'code', lang: 'bash', caption: "Commands for scenario 3. Output sketched from documented behaviour.", source: r`kubectl describe rs -n team-a -l app=orders | grep -A2 -i forbidden
kubectl describe resourcequota team-quota -n team-a
kubectl get pods -n team-a -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.spec.containers[0].resources.requests}{"\n"}{end}'

# Error creating: pods "orders-7d9f-x2k" is forbidden: exceeded quota: team-quota,
#   requested: requests.cpu=500m, used: requests.cpu=5, limited: requests.cpu=5` },
        { type: 'callout', tone: 'example', title: "Scenario 4: \"weekly users of the CLI are up 40 percent, deployments through it are flat\"", text: "Symptom: the dashboard is green on usage and flat on the outcome. First command: count scaffold events and first-deploy events per week from your event files, because the gap between them is the funnel. Second: group abandoned services by the last milestone they reached (repo created, first green CI, staging deploy). Third: pick three services stuck at the biggest drop and ask their owners what blocked them. Root cause in the typical case: a permission or approval step between staging and production that the template does not mention, so people try the tool and give up at the same place. Fix: remove or automate that step, and document it in the generated README. Prevention: report time to first deploy at p50 and p90 per template version, so a stuck minority shows up in the p90 instead of hiding in an average." },
        { type: 'code', lang: 'bash', caption: "A first look at the funnel from the Lab 3 event files; in production the same question is a SQL query.", source: r`echo "scaffolded: $(wc -l < metrics/scaffolded.jsonl | tr -d ' ')"
echo "reached prod: $(grep -c '"status": "success"' metrics/deploys.jsonl)"` },
        { type: 'code', lang: 'text', caption: "Real output on the synthetic Lab 3 data: all 20 scaffolded services reached production, so this particular dataset has no funnel gap. The point is the shape of the check; run it on your own events.", source: r`scaffolded: 20
reached prod: 20` },
      ],
    },
    // @@NEXT@@
  ],
  sources: [
    { title: 'CNCF TAG App Delivery: Platforms white paper', url: 'https://tag-app-delivery.cncf.io/whitepapers/platforms/', note: 'Definition of an internal platform, platform as a product, capability domains and measures of success. Read in full for the platform-as-product and metrics sections.' },
    { title: 'Backstage: descriptor format of catalog entities', url: 'https://backstage.io/docs/features/software-catalog/descriptor-format', note: 'Required envelope fields, metadata.name rules, spec.owner entity references, lifecycle values and dependsOn. The project-slug annotation is not defined on this page; it belongs to the GitHub plugin docs.' },
    { title: 'Backstage: system model', url: 'https://backstage.io/docs/features/software-catalog/system-model', note: 'Definitions of Component, API, Resource, System, Domain, User and Group, used for the catalog data model section.' },
    { title: 'Backstage: writing software templates', url: 'https://backstage.io/docs/features/software-templates/writing-templates', note: 'Stable 1.58 documentation: Template anatomy, expression syntax, step output references and bracket notation for dashed ids, built-in action names.' },
    { title: 'GitHub Docs: reusing workflows', url: 'https://docs.github.com/en/actions/sharing-automations/reusing-workflows', note: 'Job-level uses syntax, SHA, tag and branch refs, workflow_call, secrets: inherit and the nesting limit.' },
    { title: 'GitHub Docs: secure use reference for Actions', url: 'https://docs.github.com/en/actions/reference/security/secure-use', note: 'pull_request_target with untrusted checkouts, workflow_run for privilege separation, and pinning actions to full commit SHAs.' },
    { title: 'Atlantis: repo-level atlantis.yaml', url: 'https://www.runatlantis.io/docs/repo-level-atlantis-yaml.html', note: 'autoplan.when_modified semantics (relative to dir, overrides defaults) and apply_requirements values.' },
    { title: 'Crossplane docs: composite resource definitions', url: 'https://docs.crossplane.io/latest/composition/composite-resource-definitions/', note: 'Read at the v2.5 latest label: XRD schema role, scope defaulting to Namespaced, claims tied to the LegacyCluster scope.' },
    { title: 'Crossplane docs: managed resources', url: 'https://docs.crossplane.io/latest/managed-resources/managed-resources/', note: 'managementPolicies default and supported values. The page does not document deletionPolicy, so this guide does not rely on it.' },
    { title: 'Kubernetes: configure a PodDisruptionBudget', url: 'https://kubernetes.io/docs/tasks/run-application/configure-pdb/', note: 'minAvailable and maxUnavailable semantics and maxUnavailable: 0 blocking voluntary disruption. The drain-retry behaviour is general Kubernetes behaviour, partly beyond the portion read.' },
    { title: 'Kubernetes: resource quotas', url: 'https://kubernetes.io/docs/concepts/policy/resource-quotas/', note: 'Admission enforcement with HTTP 403, requests required under a compute quota, LimitRange defaults, and Deployments creating while pods are rejected. Only the first part of the long page was read.' },
    { title: 'DORA: software delivery performance metrics', url: 'https://dora.dev/guides/dora-metrics/', note: 'The five metrics in throughput and instability groups, and the replacement of MTTR by failed deployment recovery time.' },
    { title: 'Terraform and the lab scripts', note: 'Lab outputs were produced with Terraform v1.14.3, Python 3.12 and PyYAML 6.0.2 on macOS. Cluster commands in the field troubleshooting section were not run.' },
  ],
}
