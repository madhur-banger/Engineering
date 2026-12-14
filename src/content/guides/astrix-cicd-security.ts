import type { Guide } from '../guide-schema'

// Source: /Users/madhur/Desktop/astrix/docs/interview-guide/07-cicd-docker-deploy-security.md, checked against the repo files
// it quotes (no drift found on 2026-12-14) and against official docs. Facts about GitHub repository settings and the run
// history are the source guide's read-only observations at its capture time, not re-verified here.
export const guide: Guide = {
  slug: 'astrix-cicd-security',
  intro:
    "This chapter walks through the delivery pipeline of AstriX, a Jira-style project manager: five GitHub Actions workflows, a multi-stage Docker image, ECR, ECS Fargate for the API, S3 and CloudFront for the SPA, and Terraform. It is written for someone who has shipped code but never owned the path from a merged pull request to running containers. Every pattern is explained from its mechanism: why OIDC instead of access keys, why the image is scanned before a mutable tag moves, why migrations run as their own task, why hashed assets upload before index.html. The real workflow snippets come from the repository, with file references in the captions.\n\nIt is also honest about status. When the source guide checked the GitHub API, the deploy workflows had failed at the AWS authentication step every time, main was not branch-protected and the production environment had no protection rules. So the chapter treats the pipeline as a well-reasoned design with known defects, and shows how each defect is found, proven and fixed. Official docs (GitHub, AWS, Docker, npm, Sigstore) are cited where behaviour matters, and where the docs correct the source guide, the chapter says so.",
  readingMinutes: 34,
  sections: [
    {
      id: 'what-and-why',
      title: '1. What a delivery pipeline is for, and the AstriX map',
      blocks: [
        {
          type: 'p',
          text: "A delivery pipeline is a machine that turns a commit into running software and refuses to do so when something is wrong. The refusal matters as much as the delivery. Each step answers one question: does it compile, do the tests pass, does the image contain a known critical vulnerability, is the database ready for this code, did the new tasks come up healthy. A pipeline that cannot say no is only a script.\n\nThere are two halves. **Continuous integration (CI)** merges changes to a shared trunk often and verifies each one automatically. **Continuous delivery** keeps every green trunk build releasable and leaves the release to a human. **Continuous deployment** removes the human. AstriX is built as continuous deployment from trunk with an optional human gate, which is a GitHub Environment approval. Whether that gate exists is a repository setting, not something the YAML can enforce, a point we return to in section 9.",
        },
        {
          type: 'terms',
          items: [
            { term: 'Workflow, job, step', meaning: 'A workflow is one YAML file under .github/workflows. It contains jobs that run on separate runners (fresh virtual machines), and each job is a list of steps that share a filesystem.' },
            { term: 'Runner', meaning: 'The machine that executes a job. GitHub-hosted runners are ephemeral: every job starts clean, so nothing is cached unless you export it.' },
            { term: 'OIDC (OpenID Connect)', meaning: 'A protocol where one party (GitHub) signs a token that describes who is asking, and another party (AWS) decides whether to trust it. It replaces stored access keys with short-lived credentials.' },
            { term: 'JWT and claims', meaning: 'The signed token GitHub issues. Its claims are fields such as iss (issuer), aud (audience), sub (subject) and repository. AWS policy conditions match on these.' },
            { term: 'ECR, ECS, Fargate', meaning: 'ECR stores container images. ECS runs them as tasks described by a task definition. Fargate runs those tasks without you managing servers.' },
            { term: 'Task definition revision', meaning: 'A versioned, immutable record of image, environment, secrets and resources. An ECS service points at exactly one revision at a time.' },
            { term: 'Rolling deployment', meaning: 'Replace running tasks gradually, bounded by a minimum healthy percent and a maximum percent of the desired count.' },
            { term: 'Circuit breaker', meaning: 'An ECS feature that marks a deployment as failed when new tasks keep failing to start or pass health checks, and can roll back automatically.' },
            { term: 'Expand/contract', meaning: 'A way to change a database schema in several deploys so that both the previous and the next code version work against the live schema.' },
            { term: 'SBOM, signing, provenance', meaning: 'A software bill of materials lists the components in an artifact; a signature proves who published it; provenance records which build produced it.' },
            { term: 'SHA pinning', meaning: 'Referencing a third-party action by its full commit hash instead of a movable tag, so the code you reviewed is the code that runs.' },
            { term: 'DORA metrics', meaning: 'Deployment frequency, lead time for changes, change failure rate and time to restore service: four outcome measures of delivery performance.' },
          ],
        },
        {
          type: 'p',
          text: "Here is the whole AstriX pipeline on one page. Read it top to bottom; every later section zooms into one box. Notice the order of the backend steps, because each ordering is a safety decision: scan before promoting the mutable tag, migrate before rolling the service, upload hashed frontend files before the HTML that references them.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The pipeline as designed (from the source guide, section 1). The two deploy workflows run in parallel when a push touches both trees.',
          source: `developer -> PR to main
   |
   v   pr-check.yml (no AWS credentials)
   |   secret-scan  : gitleaks over full history
   |   backend      : lint, npm audit, drizzle drift check, build,
   |                  coverage-gated tests, docker build, Trivy
   |   frontend     : lint, audit, tests, vite build
   v
 main --push--> deploy-backend.yml           deploy-frontend.yml
                 verify (lint, build, test)    verify (lint, test)
                 environment: production       environment: production
                 OIDC -> AWS role              OIDC -> AWS role
                 push image :<sha> to ECR      read API URL from SSM
                 wait for ECR scan, no CRIT    vite build
                 retag :latest                 s3 sync assets (immutable)
                 run migrations (ECS task)     s3 sync public files (1 h)
                 update-service, rolling       s3 sync html (no-cache)
                 wait services-stable          cloudfront invalidate`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Designed is not the same as operating',
          text: "The source guide queried the GitHub API read-only: five of five backend deploy runs and three of three frontend runs failed at 'Configure AWS credentials'. The current deploy workflows (with the verify job, scan gate and migration task) had never executed on main. This chapter teaches the design and the defects together. When you describe the project to someone, say which parts you have seen run.",
        },
      ],
    },
    {
      id: 'pr-checks',
      title: '2. The pull request check: one failure prevented per step',
      blocks: [
        {
          type: 'p',
          text: "pr-check.yml runs on every pull request to main and never touches AWS. That is deliberate: code from a branch should be able to prove itself without holding any cloud credential. Each step prevents one named failure, so it helps to learn them as pairs: the step and the incident it stops.\n\n**Secret scanning** with gitleaks uses `fetch-depth: 0`. A shallow clone only has the tip commit, so a key committed in the first commit of a PR and deleted in the last would be invisible. **Install** uses `npm ci`, which per the npm docs requires a lockfile, exits with an error if `package.json` and the lockfile disagree, deletes `node_modules` first and never rewrites your manifests. That strictness is the reproducibility guarantee. **Audit** with `--omit=dev --audit-level=high` checks only what ships, because a high advisory in a test runner does not reach production.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Backend job, trimmed (.github/workflows/pr-check.yml). The drift step is the project-specific one: a schema change without its migration fails the PR.',
          source: `  check-backend:
    name: Backend Build Check
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v4
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm audit --omit=dev --audit-level=high

      # A schema.ts change without its generated migration would deploy code
      # expecting columns or indexes the database doesn't have.
      - name: Check schema and migrations agree
        run: |
          npx drizzle-kit check
          npx drizzle-kit generate --name drift-check
          if [ -n "$(git status --porcelain src/db/migrations)" ]; then
            echo "::error::schema.ts has changes with no migration."
            exit 1
          fi

      - run: npm run build
      - run: npm run test:coverage
      - run: docker build -t astrix-backend:pr-\${{ github.event.pull_request.number }} .`,
        },
        {
          type: 'p',
          text: "Read the drift check slowly, because it is a good pattern to steal. `drizzle-kit generate` compares `schema.ts` against the stored snapshot and, if they differ, writes a new SQL file. Nobody commits that file in CI, so `git status --porcelain` suddenly prints a line, the test `[ -n ... ]` is true and the job fails. If the schema and migrations already agree, nothing is written and the output is empty. The step needs no database because it diffs files, not a live schema. What it proves is presence of a migration, not that the migration is safe: locks, destructive changes and expand/contract remain review work.\n\nThe coverage gate is the other strong check: statements 90, branches 85, functions 90 and lines 90 for the backend, with a real Postgres 16 and Redis 7 started by testcontainers. The runner already has Docker, so no service containers need declaring in the YAML. The frontend has tests but no coverage threshold, an asymmetry worth naming.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: tracing the drift check on two PRs',
          text: "PR A adds `priority` to the tasks table in schema.ts and commits the generated file 0007_add_priority.sql. In CI, `generate` compares the schema to the snapshot that migration 0007 already updated, finds no difference, writes nothing, `git status --porcelain` prints nothing, and the job passes. PR B edits schema.ts the same way but forgets to run generate. In CI the snapshot is stale, so `generate` writes a new file 0007_drift-check.sql. Now `git status --porcelain` prints `?? src/db/migrations/0007_drift-check.sql`, the string is non-empty, the script prints the error and exits 1. The merge is blocked before any code that reads `priority` can reach a database without that column.",
        },
        {
          type: 'p',
          text: "Two caveats the source guide records. First, `audit`, the drift check and the Trivy scan run only on pull requests; the deploy workflows re-run lint, build and tests but not those three, so a direct push to main skips them. The fix is to extract the shared checks into a reusable workflow called with `workflow_call` from both places. Second, the frontend build uses `VITE_API_BASE_URL=https://placeholder.example.com`. Vite inlines `VITE_*` variables into the bundle at build time, so this build only proves the app compiles. The deploy rebuilds with the real URL, which means the frontend artifact is not promotable across environments and anything named `VITE_*` is public by definition.",
        },
      ],
    },
    {
      id: 'oidc',
      title: '3. OIDC: how a workflow becomes an AWS role without a stored key',
      blocks: [
        {
          type: 'p',
          text: "The old way to let CI talk to AWS was an IAM user with an access key stored as a GitHub secret. That key is long-lived: it works until someone rotates it, any workflow step or malicious dependency can read it, and leaks are silent. OIDC federation replaces it with a short exchange. GitHub signs a JWT for the running job, the workflow sends it to AWS STS, and STS returns temporary credentials only if the token satisfies the role's trust policy.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The handshake. The action aws-actions/configure-aws-credentials performs steps 1 to 4 and exports AWS_* variables for later steps.',
          source: `GitHub job                 GitHub OIDC issuer                       AWS STS
   | 1. request ID token (needs permissions: id-token: write)
   |------------------------------>|
   | 2. signed JWT: iss, aud, sub, repository, ref, environment ...
   |<------------------------------|
   | 3. AssumeRoleWithWebIdentity(RoleArn, WebIdentityToken)
   |----------------------------------------------------------->|
   |      STS fetches the issuer's keys, verifies signature + expiry,
   |      evaluates the role's TRUST POLICY (aud, sub conditions)
   | 4. temporary credentials (AccessKeyId, Secret, SessionToken)
   |<-----------------------------------------------------------|
   | 5. API calls signed with the temporary credentials`,
        },
        {
          type: 'p',
          text: "Three pieces on the AWS side. The **OIDC provider** tells IAM to trust tokens from `https://token.actions.githubusercontent.com`. The **role** has a trust policy that says who may assume it. The **permission policy** says what the role may do once assumed. The trust policy is where security lives: without a `sub` condition, any GitHub repository could assume your role. GitHub's docs say to define at least one condition, and the action's README recommends `StringEquals` or `StringLike` on both `aud` and `sub`, and warns against `ForAllValues:` in an Allow statement.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/iam/main.tf, trust policy as written in the repo (trimmed). It accepts exactly one subject.',
          source: `assume_role_policy = jsonencode({
  Version = "2012-10-17"
  Statement = [{
    Effect    = "Allow"
    Principal = { Federated = aws_iam_openid_connect_provider.github[0].arn }
    Action    = "sts:AssumeRoleWithWebIdentity"
    Condition = {
      StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
      }
      StringLike = {
        "token.actions.githubusercontent.com:sub" = [
          "repo:\${var.github_org}/\${var.github_repo}:ref:refs/heads/main"
        ]
      }
    }
  }]
})`,
        },
        {
          type: 'p',
          text: "Now the subtle part. The `sub` value is not fixed; GitHub composes it from the job's context. From GitHub's OIDC reference, the default formats are below. The trust policy above lists only the first row, so it matches a plain push or manual dispatch with no environment, and nothing else.",
        },
        {
          type: 'table',
          caption: 'Default sub claim formats (GitHub OIDC reference). ORG and REPO are placeholders.',
          head: ['Job context', 'sub claim', 'Accepted by the AstriX trust policy'],
          rows: [
            ['Push or dispatch, no environment: line', 'repo:ORG/REPO:ref:refs/heads/BRANCH', 'Yes, but only for BRANCH = main'],
            ['Job declares environment: production', 'repo:ORG/REPO:environment:production', 'No'],
            ['pull_request event, no environment', 'repo:ORG/REPO:pull_request', 'No'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: matching a token against the condition',
          text: "The deploy job in deploy-backend.yml declares `environment: production`. GitHub signs a token with `sub = repo:madhur-banger/AstriX:environment:production` and `aud = sts.amazonaws.com`. STS evaluates two conditions. The `aud` check passes: the audience equals sts.amazonaws.com. The `sub` check compares against the single allowed pattern `repo:madhur-banger/AstriX:ref:refs/heads/main`. The strings differ after `AstriX:`, so StringLike fails and STS rejects the call. The same logic rejects the infra plan job on pull_request and the infra-apply job. Only a job with no environment on main would succeed. That is a mismatch provable from the code alone; whether the provider and role exist in the AWS account at all is a separate fact only CloudTrail or the IAM console can show.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'One fix: list the environment subjects the workflows actually present. The better fix is two roles, one read-only for pull_request plans and one for deploys.',
          source: `StringLike = {
  "token.actions.githubusercontent.com:sub" = [
    "repo:\${var.github_org}/\${var.github_repo}:environment:production",
    "repo:\${var.github_org}/\${var.github_repo}:environment:infra-apply"
  ]
}`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what the official docs and the action say',
          text: "GitHub's OIDC reference states that a job referencing an environment emits the environment form of sub, and that id-token: write only lets the job request a token and grants no other write access. The aws-actions/configure-aws-credentials README says the default audience is sts.amazonaws.com and the default session lasts one hour (3600 seconds, configurable from 900 to 43200). Both pages also mention a newer sub format for repositories created on or after 15 July 2026 that adds numeric owner and repository IDs; if a trust policy still uses the name-only form for such a repository, assumption fails with 'Not authorized to perform sts:AssumeRoleWithWebIdentity'. Check which format your repository emits before writing a condition. AWS's IAM docs add that it verifies GitHub's certificate chain with its own trusted CA library and uses configured thumbprints only as a fallback, so the legacy thumbprint in the Terraform is harmless.",
        },
        {
          type: 'p',
          text: "Why this is still better than keys, and what it does not fix. A token is minted per job, bound to claims and short-lived, and CloudTrail records the federated subject, so there is nothing to rotate and a useful audit trail. But whoever can edit a workflow on an allowed ref can mint tokens, so protecting main and `.github/workflows/` is part of your AWS security. A compromised third-party action runs inside the job and can use the credentials after the auth step. Plain `pull_request` is safe because PRs from forks get a read-only token and no secrets; the dangerous trigger is `pull_request_target`, which GitHub's guide says to avoid unless needed and never combine with checking out untrusted code. AstriX uses `pull_request`.",
        },
      ],
    },
    {
      id: 'docker',
      title: '4. The Docker image: stages, layers, and what stays out',
      blocks: [
        {
          type: 'p',
          text: "A Docker image is a stack of read-only layers. Each instruction in a Dockerfile that changes the filesystem (RUN, COPY, ADD) produces a layer. Docker caches a layer by the instruction text and, for COPY, the checksums of the files copied. If a layer changes, every layer after it is rebuilt. That one rule drives how you order a Dockerfile: put things that rarely change first, things that change often last.\n\nA **multi-stage build** has several FROM lines. Each starts a new stage with its own base. You copy only chosen artifacts between stages with `COPY --from=<stage>`, so the final image contains no compiler, no tests and no source. Docker's documentation describes exactly this, including naming stages with `AS` so the reference survives reordering.",
        },
        {
          type: 'code',
          lang: 'dockerfile',
          caption: 'backend/Dockerfile as in the repo. Read the order: manifest, install, source, build; then a fresh stage with production dependencies and only dist.',
          source: `FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY tsconfig.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm  ci --omit=dev
COPY --from=builder --chown=node:node /app/dist ./dist
USER node
EXPOSE 8000
CMD ["node", "dist/index.js"]`,
        },
        {
          type: 'list',
          items: [
            "Install before source: `npm ci` runs after only the manifests are copied, so editing a .ts file reuses the cached dependency layer.",
            "A fresh production stage: `npm ci --omit=dev` installs only runtime dependencies, so TypeScript, eslint, vitest and drizzle-kit never reach the final image. The migration task still works because it uses drizzle's runtime migrator, a normal dependency.",
            "`--chown=node:node` only on dist: node_modules was installed as root and stays root-owned, so the unprivileged process cannot rewrite its own dependencies on disk.",
            "Exec-form CMD: `node` becomes PID 1 and receives SIGTERM from ECS directly, which the app uses to drain connections. Shell form would wrap it in /bin/sh -c, which does not forward signals.",
            "`ENV NODE_ENV=production` before the second install: the npm docs say omit defaults to dev only when NODE_ENV is production, so this and the explicit flag agree. The builder stage leaves it unset on purpose so devDependencies install.",
          ],
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'backend/.dockerignore (trimmed). The first block is the security-critical one.',
          source: `.env
.env.*
!.env.example
node_modules
.git
coverage
dist
tests
*.md`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what layer caching saves (illustrative timings)',
          text: "Assume these step times, which I made up for the arithmetic and did not measure: builder `npm ci` 70 s, `npm run build` 25 s, the two COPY steps 2 s each, production `npm ci --omit=dev` 40 s, everything else 3 s. On a developer machine you edit one .ts file. The manifest layers are unchanged, so builder `npm ci` and production `npm ci` are cached. Only `COPY . .` (2 s), the build (25 s), the dist copy and the rest rebuild: about 2 + 25 + 3 = 30 s. On a fresh GitHub-hosted runner nothing is cached, so the same build costs 70 + 25 + 2 + 2 + 40 + 3 = 142 s. Ordering saved 112 s locally and nothing in CI, which is why the Dockerfile order helps development but not the pipeline until you export the cache.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Schematic: how to make the cache survive between runs. The type=gha backend and mode=max are from Docker docs; pin the action by SHA in a real workflow.',
          source: `      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v7
        with:
          context: backend
          push: false
          tags: astrix-backend:ci
          cache-from: type=gha
          cache-to: type=gha,mode=max`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: BuildKit cache backends',
          text: "Docker's documentation for the GitHub Actions cache backend shows cache-from type=gha and cache-to type=gha,mode=max with docker/build-push-action. The mode defaults to min, which exports only the final image's layers; max also exports intermediate stages, which matters for multi-stage builds like this one. The docs also say to give each image its own scope when building several, and that the action fills in the cache URL and token itself. Registry-backed caches are the alternative when you want the cache outside GitHub's storage.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The base image has a calendar',
          text: "Both FROM lines say node:20-alpine, a floating tag with no digest. nodejs.org lists Node 20 as end of life since 24 March 2026 (the source guide says April; use the official date), so as of December 2026 the image and every workflow run a runtime with no security fixes. Moving to a supported LTS (22 or 24) is a small change that should land as its own PR so a regression is attributable. In the same change, pin the base by digest and add Dependabot's docker ecosystem so the next bump arrives as a pull request.",
        },
      ],
    },
    {
      id: 'deploy-backend',
      title: '5. The backend deploy, step by step',
      blocks: [
        {
          type: 'p',
          text: "deploy-backend.yml triggers on a push to main that touches `backend/**` (or the workflow's own file) and on manual dispatch. The `paths` filter means a client-only change never redeploys the API. Listing the workflow file itself means a pipeline edit exercises the new pipeline. The `verify` job runs first and exists for a stated reason in the file's comment: a direct push or a merge with checks skipped must not ship untested code, because deploys run on push to main and branch protection may not be on.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'deploy-backend.yml, header and deploy job start. needs: verify skips deploy when verify fails; environment: production is the (currently unconfigured) human gate.',
          source: `permissions:
  id-token: write
  contents: read

jobs:
  verify:
    # lint, build, test:coverage (same as PR check)
  deploy:
    needs: verify
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v4
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::\${{ secrets.AWS_ACCOUNT_ID }}:role/astrix-dev-github-actions-role
          aws-region: \${{ env.AWS_REGION }}
      - name: Login to Amazon ECR
        id: login-ecr
        uses: aws-actions/amazon-ecr-login@v2`,
        },
        {
          type: 'p',
          text: "Note two weaknesses in that header. `id-token: write` is declared at workflow level, so even `verify`, which runs `npm ci` over a large dependency tree, can request an OIDC token. Moving it into the deploy job narrows exposure. And there is no `concurrency` group and no `timeout-minutes`: two quick merges start two overlapping deploys, each with its own migration task, and a hung step runs until GitHub's platform default.\n\n**Build and push the SHA tag only.** The image is tagged with the full commit SHA, which maps any running image to one commit. The comment in the workflow explains why `latest` is not pushed yet: the task definition runs `latest`, so the moving tag must never point at an unscanned image.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'The scan gate (deploy-backend.yml, trimmed). It fails closed: a timeout or scanner failure blocks the deploy, as does any CRITICAL.',
          source: `      - name: Wait for ECR image scan and check findings
        env:
          IMAGE_TAG: \${{ github.sha }}
        run: |
          for i in $(seq 1 30); do
            STATUS=$(aws ecr describe-image-scan-findings \\
              --repository-name "$ECR_REPOSITORY" \\
              --image-id imageTag="$IMAGE_TAG" \\
              --query 'imageScanStatus.status' --output text 2>/dev/null || echo "IN_PROGRESS")
            if [ "$STATUS" = "COMPLETE" ] || [ "$STATUS" = "FAILED" ]; then
              break
            fi
            sleep 10
          done
          if [ "$STATUS" != "COMPLETE" ]; then
            echo "::error::ECR scan did not complete (status: $STATUS)."
            exit 1
          fi
          CRITICAL=$(aws ecr describe-image-scan-findings \\
            --repository-name "$ECR_REPOSITORY" --image-id imageTag="$IMAGE_TAG" \\
            --query 'imageScanFindings.findingSeverityCounts.CRITICAL' --output text 2>/dev/null || echo "0")
          CRITICAL=\${CRITICAL/None/0}
          [ "$CRITICAL" = "0" ] || { echo "::error::$CRITICAL CRITICAL findings"; exit 1; }`,
        },
        {
          type: 'p',
          text: "Two details to understand. When no CRITICAL findings exist the severity-count key is absent and `--output text` prints `None`; the `${CRITICAL/None/0}` substitution turns that into 0. And `2>/dev/null || echo IN_PROGRESS` swallows every error. If the CI role lacks `ecr:DescribeImageScanFindings`, which the source guide found by grepping the Terraform, the call fails on every poll, the loop runs its full five minutes and the error says 'scan did not complete'. The fix is to add the permission scoped to the repository and let stderr through. The ECR docs add a reason that `DescribeImages` could not have been the source of scan data: the current basic scanning does not return results through `imageScanStatus` on that API, and you must call `DescribeImageScanFindings`.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Promote after the scan, then migrate, then roll (deploy-backend.yml, trimmed).',
          source: `      - name: Promote scanned image to latest
        run: |
          docker tag $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG $ECR_REGISTRY/$ECR_REPOSITORY:latest
          docker push $ECR_REGISTRY/$ECR_REPOSITORY:latest

      - name: Run database migrations and seed
        run: |
          SERVICE=$(aws ecs describe-services --cluster $ECS_CLUSTER --services $ECS_SERVICE --query 'services[0]')
          TASK_DEF=$(echo "$SERVICE" | jq -r '.taskDefinition')
          NETWORK=$(echo "$SERVICE" | jq -c '.networkConfiguration')
          TASK_ARN=$(aws ecs run-task --cluster $ECS_CLUSTER --task-definition "$TASK_DEF" \\
            --launch-type FARGATE --network-configuration "$NETWORK" \\
            --overrides '{"containerOverrides":[{"name":"backend","command":["node","dist/db/migrate.js"]}]}' \\
            --query 'tasks[0].taskArn' --output text)
          aws ecs wait tasks-stopped --cluster $ECS_CLUSTER --tasks "$TASK_ARN"
          # read the container exit code; fail the deploy unless it is 0

      - name: Update ECS service
        run: aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --force-new-deployment

      - name: Wait for service stability
        run: aws ecs wait services-stable --cluster $ECS_CLUSTER --services $ECS_SERVICE`,
        },
        {
          type: 'p',
          text: "**Why migrations are a separate task.** If every app container migrated on start, several tasks booting together would race, and a failed migration would crash-loop the new tasks instead of failing the deploy cleanly. A GitHub runner cannot reach the database inside the VPC and should not hold database credentials. So the workflow reuses the service's own task definition and network configuration (private subnets, security group, secrets from SSM), overrides the command to `node dist/db/migrate.js`, waits for the task to stop and reads the exit code. The migrator is drizzle's runtime migrator and then seeds the RBAC roles; it exits non-zero on error. Because old tasks keep serving while new ones start, every migration must work with both the previous and next code: expand first, contract in a later deploy.\n\n**`--force-new-deployment`** starts a new deployment of the service's current task definition revision. The AWS CLI reference describes it as a way to start a deployment with no service definition changes, for example to pull a newer image under the same tag. That is why `latest` works here at all: no new revision is registered, ECS just launches fresh tasks.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the rolling arithmetic and the circuit breaker',
          text: "Desired count 2, minimumHealthyPercent 100, maximumPercent 200. The ECS docs say the minimum is rounded up and the maximum rounded down, so the floor is ceil(2 x 1.00) = 2 running healthy tasks and the ceiling is floor(2 x 2.00) = 4. ECS starts two new tasks next to the two old ones (total 4), waits until the new tasks pass the container and load-balancer checks, then stops the old two. Capacity never drops below 2. Now a trap from the same page: with desired 3 and maximumPercent 125, the ceiling is floor(3 x 1.25) = 3, so the scheduler cannot start any new task while 3 old ones run, and a deployment would stall. For the breaker, the default threshold is 50 percent of desired, clamped between 3 and 200: with desired 2, 0.5 x 2 = 1 is raised to 3, so three failed task launches mark the deployment FAILED. With desired 25 it would be 13 (12.5 rounded up), and with 400 it would be capped at 200.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: ECS resolves tags to digests, which changes the latest story',
          text: "The ECS developer guide says that by default ECS resolves the image tag in a task definition to a digest at deployment time and then uses that digest for the other tasks and for future service updates, so all tasks in a service run identical images. A forced new deployment re-resolves the tag. That narrows the source guide's worry that autoscaling can pull whatever latest points at 'at any moment': a scale-out between deployments generally uses the recorded digest. It does not remove the ordering problem, because the next deployment resolves latest again, and the migration-versus-promotion order still matters. I have not observed this on the AstriX service, so the safe check is to compare the running task's image digest with the digest of the SHA tag in ECR. The sturdier design avoids relying on it by registering a SHA- or digest-pinned task definition per deploy.",
        },
        {
          type: 'p',
          text: "The remaining ordering defect is real regardless: `latest` moves before the migration step. If migrations fail, the service stays on the old image, but `latest` already points at new code, so the next fresh deployment starts new code against the old schema. A pinned revision registered after the migration succeeds fixes both that and rollback, as the next section shows.",
        },
      ],
    },
    {
      id: 'failure-modes',
      title: '6. How deploys fail, and how to tell',
      blocks: [
        {
          type: 'p',
          text: "Most pipeline learning comes from failure, so this section is a field guide to four failures in the AstriX workflows, each with the evidence you would see and the fix. Read each as a small debugging exercise: symptom, hypothesis, test, cause.\n\n**Failure one: green but old.** `aws ecs wait services-stable` polls `describe-services` until the service has exactly one deployment and `runningCount` equals `desiredCount`, every 15 seconds and up to 40 attempts, then exits 255 (AWS CLI reference). It never checks which version is running. When new tasks keep failing, the circuit breaker marks the deployment FAILED and rolls back to the last COMPLETED deployment; after the rollback settles the waiter's condition is true again and the workflow goes green on a rejected release. Add a step that requires the primary deployment's `rolloutState` to be COMPLETED and compares a version or digest.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A post-deploy check to append after the waiter (schematic). A running-version comparison is the stronger half; expose the commit SHA from the app.',
          source: `STATE=$(aws ecs describe-services --cluster "$ECS_CLUSTER" --services "$ECS_SERVICE" \\
  --query "services[0].deployments[?status=='PRIMARY'] | [0].rolloutState" --output text)
if [ "$STATE" != "COMPLETED" ]; then
  echo "::error::rollout state is $STATE"
  exit 1
fi`,
        },
        {
          type: 'p',
          text: "**Failure two: the rollback that rolls nothing back.** rollback.yml registers a new task definition revision with the old SHA image and then calls `update-service --force-new-deployment`, with no `--task-definition`. A revision is a record; the service still points at the previous one. So ECS redeploys the same revision, which resolves `latest` again, and the wait reports success. The CLI reference for `--task-definition` says it triggers a new deployment of that revision, which is what the workflow needed.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Broken (as in rollback.yml) and fixed. The fixed form captures the new revision ARN and points the service at it.',
          source: `# broken
aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --force-new-deployment

# fixed
NEW_TD_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" \\
  --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE \\
  --task-definition "$NEW_TD_ARN"`,
        },
        {
          type: 'p',
          text: "The fix has a consequence. Once the service is pinned to a SHA revision, the next run of the forward deploy keeps running that pinned revision, and its migration step also uses the service's current task definition, so it would run the old `migrate.js`. Terraform does not repair this because `lifecycle { ignore_changes = [container_definitions] }` tells it to ignore the field. The clean design is for every forward deploy to register its own pinned revision, so deploy and rollback share one mechanism. Rollback also never reverses migrations; it is safe only if every schema change since that commit was additive.\n\n**Failure three: a failed plan that looks successful.** In infra.yml the plan step runs `terraform plan ... 2>&1 | tee file`. GitHub's default shell for `run` on Linux is `bash -e {0}` without pipefail, and the pipe's exit status is that of the last command, `tee`, which succeeds. Setting `shell: bash` makes GitHub run `bash --noprofile --norc -eo pipefail {0}` and the failure surfaces. The same job also presents `sub = ...:pull_request`, which the trust policy rejects, so it would never reach the plan.\n\n**Failure four: overlapping deploys.** Without a concurrency group, two merges in a minute start two workflows that can run two migration tasks and two `update-service` calls. GitHub's workflow syntax docs say a concurrency group allows at most one running job or workflow, and by default a newer pending run replaces an older pending one; `cancel-in-progress: true` would also kill the running one, which you do not want mid-rollout.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Serialise deploys and bound runtime. Queued runs wait; the in-flight rollout is never cancelled.',
          source: `concurrency:
  group: deploy-backend
  cancel-in-progress: false

jobs:
  deploy:
    timeout-minutes: 30
    permissions:
      contents: read
      id-token: write`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: trace a bad release through rolling plus breaker',
          text: "Desired 2, old tasks A1 and A2 serve traffic. A new image fails its startup guard because a required secret is still the CHANGE_ME placeholder, so the process exits non-zero. ECS starts B1 and B2; both exit and are replaced; each launch that does not reach RUNNING counts as a failure. After three consecutive failures (the clamped minimum threshold) the deployment becomes FAILED and, with rollback enabled, ECS returns to the last COMPLETED deployment. A1 and A2 never stopped, so users saw no outage. The waiter then sees one deployment and 2 of 2 running, so it returns success and the workflow is green. Meanwhile `latest` already points at the bad image. The point of the exercise: the breaker protected availability, the waiter hid the failure, and only a rolloutState or version check tells you the release was rejected.",
        },
      ],
    },
    {
      id: 'frontend',
      title: '7. Frontend delivery: S3, CloudFront and the order of uploads',
      blocks: [
        {
          type: 'p',
          text: "The SPA is static files. Vite builds them into `dist/`, with JavaScript and CSS under `dist/assets/` whose filenames contain a content hash, for example `index-3f9a1c.js`. The hash changes whenever the content changes, so a given URL's bytes never change. That property lets you cache those files for a year and tell the browser never to revalidate. The HTML is the opposite: `index.html` has a fixed name and is the pointer to the current hashed files, so it must be revalidated on every navigation.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'deploy-frontend.yml sync step. Three syncs in a fixed order, with --delete deliberately absent.',
          source: `      - name: Sync to S3
        working-directory: client
        run: |
          aws s3 sync dist/assets s3://$S3_BUCKET/assets \\
            --cache-control "public, max-age=31536000, immutable"
          aws s3 sync dist/ s3://$S3_BUCKET/ \\
            --exclude "assets/*" --exclude "*.html" \\
            --cache-control "public, max-age=3600"
          aws s3 sync dist/ s3://$S3_BUCKET/ \\
            --exclude "*" --include "*.html" \\
            --cache-control "no-cache"

      - name: Invalidate CloudFront
        run: |
          aws cloudfront create-invalidation \\
            --distribution-id \${{ steps.cloudfront.outputs.distribution_id }} \\
            --paths "/*"`,
        },
        {
          type: 'table',
          caption: 'The three phases and why each header is what it is.',
          head: ['Phase', 'Files', 'Cache-Control', 'Reason'],
          rows: [
            ['1', 'dist/assets/* (hashed)', 'public, max-age=31536000, immutable', 'URL bytes never change, so cache for a year and skip revalidation.'],
            ['2', 'Other non-HTML files from public/', 'public, max-age=3600', 'Unhashed names that can change; one hour is a compromise.'],
            ['3', '*.html', 'no-cache', 'Stored but revalidated each time; it points at the current chunks. no-cache is not no-store.'],
          ],
        },
        {
          type: 'p',
          text: "Order matters because upload is not atomic. For a few seconds, S3 holds old and new files together. If hashed assets go first, the old `index.html` still points at old chunks that still exist, and the new chunks sit unreferenced; when the new `index.html` lands last, everything it references is already there. Reverse the order and a visitor can fetch a new shell whose chunks 404.\n\nThere is no `--delete` for the same family of reasons. A user who loaded the site yesterday still has a tab running the old bundle, and route-level code splitting (`React.lazy`) fetches chunks by their old names when they navigate. If you delete them, S3 returns an error for the missing key. CloudFront here is configured to turn 403 and 404 into `/index.html` with status 200 (so client-side routes work on refresh), and the browser then receives HTML where it expected JavaScript, producing 'Unexpected token <'. The cost of never deleting is that the bucket only grows; an S3 lifecycle rule that expires objects under `assets/` after a generous window, such as 30 to 90 days, bounds it.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: invalidation cost and what it does not guarantee',
          text: "AWS's CloudFront pricing page lists the first 1,000 invalidation paths per month as free and $0.005 per path after that, billed per path listed. One deploy that invalidates `/*` uses one path. Twenty deploys a month use 20 paths: free. Suppose a team invalidated three explicit paths on each of 400 deploys: 1,200 paths, of which 200 are billable, 200 x $0.005 = $1.00. The money is trivial; the more important limit is behaviour. The workflow does not wait for the invalidation to finish, so success can be reported before every edge location has purged, which usually takes seconds to a couple of minutes. The local helper script, by contrast, waits with `aws cloudfront wait invalidation-completed`.",
        },
        {
          type: 'p',
          text: "The frontend rollback workflow breaks these rules. It rebuilds from the old commit and runs a single `aws s3 sync dist/ s3://bucket/ --delete` with no cache headers, no ordering and no verify job. Changed objects lose their immutable and no-cache headers, and deleted chunks cause the HTML-as-JavaScript error for open tabs. A better design keeps each build as a versioned prefix or a workflow artifact and rolls back by copying that build's `index.html` and unhashed files, leaving hashed chunks in place. Also give clients a way to notice they are stale: a small `no-cache` `/version.json` or a version header on API responses, checked on focus or navigation, with a refresh prompt on mismatch.",
        },
      ],
    },
    {
      id: 'supply-chain',
      title: '8. Supply-chain security: what you ran, and who could have changed it',
      blocks: [
        {
          type: 'p',
          text: "A software supply chain is everything between your intent and the bytes that run: dependencies, base images, build tools, CI actions, registries and the credentials that connect them. Attackers prefer it because one compromised component reaches many victims. Controls fall into two families. **Detection** finds known-bad things: secret scanners, vulnerability scanners, advisories. **Integrity** proves that what ran is what you reviewed: lockfiles, digest and SHA pins, signatures, provenance.\n\nAstriX has a decent detection layer: gitleaks with full history, `npm audit` on production dependencies, Trivy on the built image, ECR scan-on-push, tfsec for Terraform, weekly Dependabot with minor and patch updates grouped, lockfiles with `npm ci`, a non-root multi-stage image and OIDC in place of keys. The source guide's search found no SAST, no SBOM, no signing or provenance, no SHA-pinned actions, no pre-commit hooks, no dependency-review step, no `npm audit signatures`, no scheduled rescan and a gitignored Terraform lock file. Integrity is the weak half.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: tag compromises are real, and so are the fixes',
          text: "In March 2025 the popular action tj-actions/changed-files had its version tags repointed to a malicious commit (CVE-2025-30066); CISA published an alert and reporting says tags from v1 through v45.0.7 were affected during 14 to 15 March, with the exact mechanism of the repointing not established in the sources I read. In March 2026 the same pattern hit the Trivy ecosystem: Aqua's advisory GHSA-69fq-xp46-6x23 (CVE-2026-33634) says 76 of 77 version tags of aquasecurity/trivy-action were force-pushed to malicious commits with compromised credentials, exposure for trivy-action tags ran from about 17:43 UTC on 19 March to about 05:40 UTC on 20 March, and setup-trivy tags were replaced too. The only safe action version named was v0.35.0, protected by GitHub's immutable releases. The advisory's remediation is blunt: pin GitHub Actions to full, immutable commit SHAs, rotate secrets reachable by affected pipelines, and review logs from the exposure window. GitHub's own secure-use guide gives the same pin advice, and tells you to verify the SHA comes from the action's repository rather than a fork.",
        },
        {
          type: 'p',
          text: "That second incident has a direct connection to this repository. The Trivy step in pr-check.yml references `aquasecurity/trivy-action@0.24.0`, and every PR failed with 'unable to find version 0.24.0'. The advisory says the original `0.x` tags were deleted after the incident and republished with a `v` prefix (for example `v0.34.0`). That is consistent with the failure, though the right move is to list the upstream tags read-only and confirm before stating it as fact. The durable fix is not another tag; it is a full-length SHA with the version in a trailing comment.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Pin by full-length commit SHA. The placeholder stands for the 40-character hash you copy from the action repository itself.',
          source: `      - name: Scan image for vulnerabilities
        uses: aquasecurity/trivy-action@<40-char-commit-sha>  # v0.35.0
        with:
          image-ref: astrix-backend:pr-\${{ github.event.pull_request.number }}
          severity: CRITICAL,HIGH
          exit-code: '1'
          ignore-unfixed: true`,
        },
        {
          type: 'p',
          text: "Next, **expression injection**. In workflow YAML, `\${{ ... }}` is expanded by GitHub before the shell sees the script. If the expression holds untrusted text (a PR title, a branch name, a free-text dispatch input), it becomes part of the script. rollback.yml's validator for `commit_sha` does exactly this, inside the step meant to protect the later ones. GitHub's guidance is to assign the expression to an environment variable and reference the quoted variable, so the value never becomes part of the generated script. The blast radius here is small because only people with write access can dispatch the workflow and the validator has no AWS credentials, but later credentialed steps splice the same input and rely on the validator passing.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Safer form of the validator: the value arrives as data in an environment variable and is quoted when used.',
          source: `      - name: Check commit_sha looks like a git SHA
        env:
          COMMIT_SHA: \${{ inputs.commit_sha }}
        run: |
          if ! [[ "$COMMIT_SHA" =~ ^[0-9a-f]{7,40}$ ]]; then
            echo "::error::commit_sha must be a 7-40 character hex SHA"
            exit 1
          fi`,
        },
        {
          type: 'p',
          text: "**Least-privilege tokens.** GitHub's guide says to default `GITHUB_TOKEN` to read-only and raise permissions per job; the workflow syntax docs add that once any permission is specified the unspecified ones become none. The repo default is `read`, which is good, but each workflow also declares `id-token: write` at the top level. Job-level grants keep install-time code in `verify` from requesting an OIDC token, since a malicious install script can ask the runtime for one when the permission exists. `npm ci --ignore-scripts` is a further layer to test, because the npm docs state that ignore-scripts defaults to false.\n\n**SBOMs and signing.** A software bill of materials (SPDX or CycloneDX) is a machine-readable inventory. When a new CVE lands you search stored SBOMs per image digest and know which running images are affected without rescanning. Signing proves origin. In Sigstore's keyless mode, cosign obtains a short-lived certificate from Fulcio that binds an ephemeral key to the job's OIDC identity and records the signature in the Rekor transparency log, so there is no long-lived key to protect. ECS has no native admission control for signatures, so on this stack you would verify with `cosign verify` as a pipeline step; on Kubernetes an admission policy does it. Sign digests, not tags, because a tag can move.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Schematic, not in the repo: SBOM then keyless signature of a pushed digest. Both tools are installed by SHA-pinned actions in a real workflow.',
          source: `      - name: Generate SBOM (CycloneDX)
        run: trivy image --format cyclonedx --output sbom.cdx.json "$IMAGE_URI"

      - name: Sign image digest (keyless, uses the job's OIDC identity)
        run: cosign sign --yes "$ECR_REGISTRY/$ECR_REPOSITORY@$DIGEST"

      - name: Verify before registering the task definition
        run: |
          cosign verify "$ECR_REGISTRY/$ECR_REPOSITORY@$DIGEST" \\
            --certificate-identity-regexp "^https://github.com/madhur-banger/AstriX/" \\
            --certificate-oidc-issuer https://token.actions.githubusercontent.com`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Dependabot: the existing config has npm x2, github-actions and terraform. Adding docker makes base-image bumps visible (.github/dependabot.yml, extended).',
          source: `version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/backend"
    schedule: { interval: "weekly" }
    groups:
      backend-minor-patch: { update-types: ["minor", "patch"] }
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule: { interval: "weekly" }
  - package-ecosystem: "docker"
    directory: "/backend"
    schedule: { interval: "weekly" }`,
        },
        {
          type: 'p',
          text: "One honest limit: GitHub's Dependabot docs list `docker` and `github-actions` as supported ecosystems, but the pages I read do not say how Dependabot treats an action pinned by SHA with a version comment. Test that on a branch before relying on it. And remember what pinning does not do. A SHA pin stops a tag from being moved under you; it does not protect you from a legitimately published malicious release you choose to upgrade to, which is why grouped update PRs should be read, not rubber-stamped.",
        },
      ],
    },
    {
      id: 'governance-and-measure',
      title: '9. Governance, secrets, measurement and a checklist',
      blocks: [
        {
          type: 'p',
          text: "Everything in the YAML is only as strong as the settings around it, and settings are not in version control. **CODEOWNERS** maps paths to reviewers, but per GitHub's docs it blocks merging only when a branch protection rule or ruleset enables 'Require review from Code Owners'; approval from any one listed owner satisfies it, and the bottom-most matching pattern wins. AstriX lists one owner for everything and for `/infra/`, `/.github/workflows/` and `backend/Dockerfile`, so it expresses intent. With one owner and no protection it is advisory, and a sole author cannot approve their own PR anyway.\n\n**Environments** are the deploy gate. GitHub's docs list required reviewers (up to six; any one approval lets the job proceed; optional prevent-self-review), a wait timer and deployment branch rules. They also say that referencing an environment that does not exist creates it with no rules, which is exactly how `infra-apply` would appear. And an environment changes the OIDC `sub`, so these settings and the IAM trust policy have to agree. The settings that would make the intent real are: a ruleset on main requiring the four PR checks, a review and code-owner approval, and blocking force pushes; reviewers and a main-only branch rule on `production`; and a created, protected `infra-apply`.",
        },
        {
          type: 'p',
          text: "**Secrets** follow one path. Locally they live in gitignored `.env` files, and `.dockerignore` keeps `.env*` out of build contexts. In AWS, runtime secrets are SSM Parameter Store SecureStrings referenced from the task definition's `secrets` block with `valueFrom`. The task execution role reads and decrypts them when the container starts and injects environment variables. The ECS docs state that a later change to the parameter does not reach running containers: launch a new task or force a new deployment. Terraform creates two parameters as `CHANGE_ME` placeholders so real values never enter state, and the app's startup guard refuses to boot in production while a required value is a placeholder, which turns a missing secret into a failed deployment instead of a silently broken service. The CI role can read `/astrix/dev/*` but cannot decrypt SecureStrings without `kms:Decrypt`; that is a lucky side effect, and narrowing the resource to the one parameter the frontend build needs is the designed control.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: DORA numbers, and what you can honestly say',
          text: "Suppose a month with 20 production deployments, 3 of which caused an incident or a rollback. Change failure rate is failed deployments divided by total: 3 / 20 = 0.15, or 15 percent. For lead time, the pipeline's polling ceilings give a floor-free upper bound on waits: the scan loop is at most 30 x 10 s = 300 s = 5 min, and the services-stable waiter is at most 40 x 15 s = 600 s = 10 min, so the polling alone can add up to 15 minutes on top of tests, build and the migration task. Those are ceilings from the code, not measurements. For AstriX today the honest statement is different: automated deploys had not completed when checked, so deployment frequency was about zero, and change failure rate and time to restore are not tracked because no event store exists. To measure, record each deploy (workflow run ID, SHA, timestamps) using GitHub's Deployments API, which `environment:` already populates, mark failures when a rollback or the breaker fires, and compute the numbers weekly.",
        },
        {
          type: 'table',
          caption: 'Defects found in this pipeline, in the order they block delivery. Each is evidenced in the source guide; fix them in this order and prove each in a sandbox.',
          head: ['#', 'Defect', 'Fix'],
          rows: [
            ['1', 'OIDC trust accepts only ref:refs/heads/main but jobs with an environment or pull_request send other subjects', 'Add environment subjects, split plan and deploy roles, confirm provider and role exist'],
            ['2', 'Environments and main have no protection; infra-apply does not exist', 'Ruleset with required checks and code-owner review; reviewers and branch rule on environments'],
            ['3', 'Rollback registers a revision but never deploys it', 'Capture the ARN, update-service --task-definition, register a pinned revision on every deploy'],
            ['4', 'Role lacks ecr:DescribeImageScanFindings and the loop swallows errors', 'Add the action scoped to the repo; stop hiding stderr'],
            ['5', 'Trivy action ref does not resolve', 'Pin by commit SHA after confirming upstream tags'],
            ['6', 'latest moves before migrations', 'Deploy a digest-pinned revision after the migration succeeds'],
            ['7', 'plan piped to tee hides failures', 'shell: bash or set -o pipefail'],
            ['8', 'Node 20 is end of life', 'Move to a supported LTS and pin by digest'],
            ['9', 'No concurrency, no timeouts, workflow-wide id-token, tag-pinned actions, injectable input', 'concurrency group, timeout-minutes, job-level permissions, SHA pins, env for inputs'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: verify first, change second',
          text: "The read-only investigation commands carry most of the debugging value and are safe anywhere: `aws ecs describe-services` for deployments, rolloutState and recent events, `aws ecs describe-task-definition` for the image, `aws ecr describe-images` to map tags to digests, and CloudTrail's AssumeRoleWithWebIdentity events for federation errors. Anything that changes live infrastructure (registering revisions, updating services, applying Terraform) should go through the reviewed pipeline or a reviewed operator command, never an ad-hoc call. Before repeating any GitHub-settings claim, re-run the `gh api` read calls, because settings drift and the source guide's observations are a snapshot.",
        },
        {
          type: 'list',
          items: [
            "Order mutations so the irreversible step comes after the steps that can fail: scan, then promote; migrate, then roll; hashed assets, then index.html.",
            "OIDC removes the stored key, not the trust problem: the sub condition must list the subjects your jobs actually send (ref, environment, pull_request), and workflow edit rights are token-minting rights.",
            "A green waiter is not a live release: check rolloutState COMPLETED and compare a version or digest, because the circuit breaker can roll back while the workflow stays green.",
            "Pin third-party actions by full commit SHA and give id-token write only to the job that needs it; tags were force-pushed in the tj-actions and Trivy incidents.",
            "Settings are part of the system: CODEOWNERS, environments and branch protection enforce nothing until repository settings turn them on, so check them and keep a compensating control until they do.",
          ],
        },
      ],
    },
  ],
  sources: [
    { title: 'GitHub Docs: OpenID Connect reference', url: 'https://docs.github.com/en/actions/reference/security/oidc', note: 'Default sub claim formats for branch, environment and pull_request, what id-token: write grants, and the newer ID-qualified sub format.' },
    { title: 'GitHub Docs: Secure use reference', url: 'https://docs.github.com/en/actions/reference/security/secure-use', note: 'Pinning actions to a full-length commit SHA, avoiding script injection with intermediate environment variables, least-privilege GITHUB_TOKEN, pull_request_target cautions.' },
    { title: 'aws-actions/configure-aws-credentials README', url: 'https://github.com/aws-actions/configure-aws-credentials', note: 'OIDC usage, trust policy conditions on aud and sub, default sts.amazonaws.com audience and one-hour session duration.' },
    { title: 'AWS IAM: Create an OpenID Connect identity provider', url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html', note: 'How IAM validates OIDC issuers, trusted CA library, thumbprint fallback and required claims.' },
    { title: 'Amazon ECS: How the deployment circuit breaker detects failures', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html', note: 'BOUNDED_PERCENT default 50 clamped to 3-200, rollback to the last COMPLETED deployment, rolling-controller-only support.' },
    { title: 'Amazon ECS: Deploy services by replacing tasks (rolling update)', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html', note: 'minimumHealthyPercent rounded up, maximumPercent rounded down, and container image digest resolution (versionConsistency).' },
    { title: 'AWS CLI: ecs update-service', url: 'https://docs.aws.amazon.com/cli/latest/reference/ecs/update-service.html', note: '--force-new-deployment semantics and --task-definition triggering a new deployment.' },
    { title: 'AWS CLI: ecs wait services-stable', url: 'https://docs.aws.amazon.com/cli/latest/reference/ecs/wait/services-stable.html', note: 'Waiter condition (one deployment and runningCount equals desiredCount), 15 s poll, 40 attempts, exit code 255.' },
    { title: 'Amazon ECR: Scan images for software vulnerabilities', url: 'https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html', note: 'Basic scanning covers OS packages; enhanced scanning via Inspector adds language packages and continuous rescans; use DescribeImageScanFindings for results.' },
    { title: 'Amazon ECR: Preventing image tags from being overwritten', url: 'https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html', note: 'ImageTagAlreadyExistsException on pushing an existing tag and IMMUTABLE_WITH_EXCLUSION filters.' },
    { title: 'Amazon ECS: Pass Systems Manager parameters as environment variables', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-ssm-paramstore.html', note: 'Secrets are injected at container start and need a new task or forced deployment to update.' },
    { title: 'Docker Docs: GitHub Actions cache backend', url: 'https://docs.docker.com/build/cache/backends/gha/', note: 'cache-from type=gha and cache-to type=gha,mode=max with docker/build-push-action.' },
    { title: 'Docker Docs: Multi-stage builds', url: 'https://docs.docker.com/build/building/multi-stage/', note: 'Several FROM stages, COPY --from, named stages.' },
    { title: 'npm Docs: npm ci', url: 'https://docs.npmjs.com/cli/v10/commands/npm-ci', note: 'Requires a lockfile, errors on mismatch, removes node_modules, never writes manifests; omit defaults tied to NODE_ENV.' },
    { title: 'GitHub Docs: Workflow syntax', url: 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax', note: 'Default shell bash -e versus explicit bash with pipefail, concurrency groups, job-level permissions.' },
    { title: 'GitHub Docs: Managing environments for deployment', url: 'https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments', note: 'Required reviewers, wait timers, deployment branch rules, and auto-creation of a referenced environment.' },
    { title: 'GitHub Docs: About code owners', url: 'https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners', note: 'Code owner review is enforced only by branch protection; file locations; last matching pattern wins.' },
    { title: 'Aqua Trivy advisory GHSA-69fq-xp46-6x23 (CVE-2026-33634)', url: 'https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23', note: 'March 2026 force-push of trivy-action tags, safe version v0.35.0, republished v-prefixed tags and the SHA-pinning remediation.' },
    { title: 'CISA alert: Supply chain compromise of a third-party GitHub Action (CVE-2025-30066)', url: 'https://www.cisa.gov/news-events/alerts/2025/03/18/supply-chain-compromise-third-party-github-action-cve-2025-30066', note: 'The March 2025 tj-actions/changed-files tag compromise.' },
    { title: 'Sigstore: Signing overview (cosign keyless)', url: 'https://docs.sigstore.dev/cosign/signing/overview/', note: 'Keyless signing with OIDC identity, Fulcio short-lived certificates and the Rekor transparency log.' },
    { title: 'Node.js: Previous releases', url: 'https://nodejs.org/en/about/previous-releases', note: 'Node 20 end-of-life date (24 March 2026) and current LTS lines.' },
    { title: 'Amazon CloudFront pricing (pay as you go)', url: 'https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/', note: 'First 1,000 invalidation paths per month free, then per-path pricing.' },
  ],
}
