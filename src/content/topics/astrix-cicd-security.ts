import type { Topic } from '../schema'

// Source: /Users/madhur/Desktop/astrix/docs/interview-guide/07-cicd-docker-deploy-security.md (read in full, 2,280 lines).
// Ground-truth facts about GitHub settings, run history and AWS-side state (branch protection absent, environments without
// rules, five failed deploy runs at the OIDC step) are the source's own read-only observations at capture time. They are
// not re-verified here and can change; say "as of when I checked" and re-run the gh api calls before repeating them.
// Spot-checked against the repo on 2026-12-14 with no drift found: deploy-backend.yml header, scan gate, promote,
// migration task, update-service; rollback.yml register-task-definition step; deploy-frontend.yml three-phase sync;
// infra.yml plan step; iam/main.tf trust policy; backend/Dockerfile; backend/.dockerignore; migrate.ts; dependabot.yml;
// ecr/main.tf mutability and scan_on_push; ecs/main.tf circuit breaker; CODEOWNERS.
// Corrected against official docs while writing: Node 20 end of life is 2026-03-24 on nodejs.org (the source says April);
// the trivy-action tags 0.x were deleted and republished with a v prefix after the March 2026 compromise (GHSA-69fq-xp46-6x23);
// ECS resolves image tags to digests at deployment (versionConsistency), which narrows the source's "autoscaling pulls
// :latest at any moment" claim; ECR basic scanning covers OS packages only per the ECR docs.
export const topic: Topic = {
  slug: 'astrix-cicd-security',
  number: 55,
  title: 'AstriX 7: CI/CD, Docker, deploys and supply-chain security',
  tier: 'Projects',
  emoji: '🚢',
  blurb: 'GitHub Actions workflows, OIDC, image scanning, rollbacks and supply-chain controls.',
  chains: [
    // ───────────── 1. Pipeline map ─────────────
    {
      id: 'cicd-map',
      title: 'Merge to traffic: walk the whole pipeline',
      level: 'warmup',
      setup: `AstriX has five GitHub Actions workflows (PR check, deploy backend, deploy frontend, infrastructure, rollback), a multi-stage Dockerfile, and one AWS environment. The interviewer opens with the broad question and will test whether you volunteer the honest status.`,
      steps: [
        {
          id: 'cicd-map-1',
          kind: 'open',
          interviewer: `Walk me through what happens from merging a pull request to new backend code serving traffic.`,
          modelAnswer: "A push to `main` that touches `backend/**` starts `deploy-backend.yml`. First a `verify` job re-runs lint, the TypeScript build and the coverage-gated tests, because I do not want to depend on branch protection having run them.\n\nThen the `deploy` job, which declares the `production` GitHub Environment, assumes an AWS role through OIDC, builds the image and pushes it to ECR tagged with the commit SHA only. ECR scans on push. The workflow polls the scan for up to five minutes and fails on a timeout or any CRITICAL finding. Only after that does it retag the same image as `latest`, because the task definition runs `latest`.\n\nNext it runs migrations as a one-off Fargate task with the service's own task definition and network, overriding the command to `node dist/db/migrate.js`, and it checks the exit code. Only then does it call `update-service --force-new-deployment`, and ECS does a rolling replacement, 100 percent minimum healthy and 200 percent maximum. It waits on `services-stable`.\n\nI should say upfront that this is the designed flow. When I last checked, every deploy run had failed at the OIDC step, so I would not claim it has run end to end.",
          keyPoints: [
            `verify job re-runs lint, build and coverage-gated tests instead of trusting branch protection`,
            `SHA tag pushed first, scan gate, then latest, then migration task, then update-service`,
            `Rolling 100/200 with health checks, then wait on services-stable`,
            `States up front that the deploy path had not completed successfully when checked`,
          ],
        },
        {
          id: 'cicd-map-2',
          kind: 'mcq',
          bridge: `Good, you led with status. Let me check you know what starts each workflow.`,
          interviewer: `A developer changes only a file under client/. Which of these happens?`,
          options: [
            { text: `deploy-backend.yml runs because every push to main runs every deploy workflow`, why: `Wrong: the workflow has a paths filter on backend/** plus its own file, so a client-only change does not trigger it.` },
            { text: `deploy-frontend.yml runs (paths filter on client/**) and deploy-backend.yml does not`, why: `Correct: each deploy workflow filters on its own tree, so the two pipelines are independent.` },
            { text: `Nothing runs until someone clicks workflow_dispatch`, why: `Wrong: both deploy workflows trigger on push to main; workflow_dispatch is only an extra manual path.` },
            { text: `Only pr-check.yml runs, because deploy workflows run only on tags`, why: `Wrong: none of the deploy workflows use tag triggers; they fire on push to main.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-map-3',
          kind: 'oneword',
          bridge: `Right. The same filter has a side effect I want you to name.`,
          interviewer: `Editing the workflow file itself also redeploys, because the file is listed in the trigger filter. What is the YAML key that holds those file patterns? One word.`,
          accepted: [`paths`, `on.push.paths`, `paths filter`],
          explanation: `The key is paths under on.push. Listing the workflow's own file there means a pipeline change is exercised by the next push. The trade-off is that anything outside backend/** that the backend depends on would be missed; today nothing shared exists.`,
        },
        {
          id: 'cicd-map-4',
          kind: 'open',
          bridge: `OK. Now the part most candidates skip: is this continuous delivery or continuous deployment?`,
          interviewer: `You reference a production environment. So is a human approving every deploy, yes or no, and how do you know?`,
          modelAnswer: "By design it is meant to be continuous delivery: the deploy jobs declare `environment: production`, which pauses for required reviewers. But the YAML only names the environment. The rules live in repository settings, and when I queried the GitHub API both environments had empty protection rules. So as configured it is effectively continuous deployment: a push to main would go straight through if the credentials worked.\n\nI know because I checked with `gh api` rather than assuming. Two more things were also off: `main` had no branch protection or rulesets, and the `infra-apply` environment that `infra.yml` references did not exist yet. GitHub auto-creates an unprotected environment on first reference.\n\nMy fix is settings, not code: required reviewers and a deployment branch rule on `production`, and a ruleset on `main` with required checks. And I would only keep an approval click if there is something to review, such as a smoke-test result. Otherwise it is theatre.",
          keyPoints: [
            `Environment YAML names the gate; reviewers and branch rules are repo settings`,
            `Checked with gh api: empty protection_rules, no branch protection, infra-apply missing`,
            `Referencing a nonexistent environment auto-creates one with no rules (GitHub docs)`,
            `Fix is configuration plus something worth reviewing`,
            `[confirm: re-run the gh api calls before saying this in an interview; settings may have changed]`,
          ],
        },
      ],
      takeaway: `Describe the pipeline in order (verify, build, scan, promote, migrate, roll, wait), then say what is only designed. A gate that lives in repo settings is not a gate until you have looked.`,
    },

    // ───────────── 2. PR gates ─────────────
    {
      id: 'cicd-pr-gates',
      title: 'What the PR check actually proves',
      level: 'warmup',
      setup: `pr-check.yml runs a secret scan, then backend lint, audit, a schema drift check, build, coverage-gated tests, a Docker build and a Trivy scan, plus a frontend job. The interviewer wants the reason behind each step.`,
      steps: [
        {
          id: 'cicd-pr-gates-1',
          kind: 'open',
          interviewer: `List the backend PR checks and tell me which failure each one prevents.`,
          modelAnswer: "Gitleaks runs first with `fetch-depth: 0`, because a secret committed and then deleted inside the PR is still in history, and a shallow clone would miss it. Then `npm ci`, which installs strictly from the lockfile and fails if `package.json` and the lockfile disagree, so installs are reproducible.\n\nLint and `npm audit --omit=dev --audit-level=high` cover style and known advisories in what actually ships. The drizzle drift check is the project-specific one: it regenerates a migration from `schema.ts` and fails if git shows a new file, which stops code that expects a column or index the database does not have.\n\nThen the TypeScript build, tests with coverage thresholds of 90, 85, 90 and 90, a Docker build of the real production Dockerfile that is not pushed, and Trivy on that image for CRITICAL and HIGH. The Docker build catches a broken Dockerfile before merge. Honest caveat: audit, drift and Trivy run only on PRs, not again on push to main.",
          keyPoints: [
            `Full-depth checkout so gitleaks sees every commit in the PR`,
            `npm ci: lockfile-strict, fails on disagreement`,
            `Drift check: generate a migration and require a clean git status`,
            `Docker build plus Trivy before merge; audit, drift and Trivy are PR-only`,
          ],
        },
        {
          id: 'cicd-pr-gates-2',
          kind: 'code-fill',
          bridge: `Good. Let me see the drift check written down.`,
          interviewer: `Fill in the two blanks so the job fails when schema.ts changed without a committed migration.`,
          lang: 'bash',
          template: `npx drizzle-kit check
npx drizzle-kit ___ --name drift-check
if [ -n "$(git ___ --porcelain src/db/migrations)" ]; then
  echo "schema.ts has changes with no migration"
  exit 1
fi`,
          blanks: [[`generate`], [`status`]],
          explanation: `drizzle-kit generate writes a new SQL file if the schema differs from the snapshot, and git status --porcelain prints a line for any new or changed file. A non-empty result means a migration was missing. Neither command connects to a database.`,
        },
        {
          id: 'cicd-pr-gates-3',
          kind: 'mcq',
          bridge: `Right. Now a subtler one about audit.`,
          interviewer: `Why does the audit step use --omit=dev?`,
          options: [
            { text: `Dev dependencies cannot have vulnerabilities`, why: `Wrong: they can, but they are not in the runtime image, so for a production risk gate they are noise.` },
            { text: `It audits only what ships, so a high advisory in vitest or eslint does not block a deploy-relevant PR`, why: `Correct: the gate answers whether the deployed artifact carries known high or critical advisories. Dev-tool advisories are a different, lower-urgency question.` },
            { text: `npm audit crashes if dev dependencies are included`, why: `Wrong: audit handles them fine; this is a policy choice about scope.` },
            { text: `It makes the install faster`, why: `Wrong: omit affects what audit reports, not install speed.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-pr-gates-4',
          kind: 'open',
          bridge: `Fine. Let me poke at a gap: the frontend side.`,
          interviewer: `The frontend job builds with VITE_API_BASE_URL set to a placeholder. Why, and what does the deploy do differently?`,
          modelAnswer: "Vite inlines `import.meta.env.VITE_*` into the JavaScript at build time. The PR build only needs to prove the app compiles and type-checks, so a placeholder URL is fine. The deploy job reads the real API URL from SSM and builds with that.\n\nThe consequence is that the frontend is not a promotable artifact. The URL is baked into the bundle, the deploy job rebuilds, and rollback rebuilds again. So what the PR built is not what shipped. If I wanted build-once, I would load a runtime `config.json` before bootstrapping, or serve the API same-origin under a path.\n\nTwo more frontend gaps: there is no coverage threshold on the frontend, unlike the backend, and anything named `VITE_*` is public by definition, so no secret may ever use that prefix.",
          keyPoints: [
            `Vite inlines VITE_ variables at build time`,
            `Placeholder in PR, real SSM value in deploy: build-per-environment`,
            `Not promotable; runtime config.json or same-origin API would fix it`,
            `No frontend coverage gate; VITE_ values are public`,
          ],
        },
      ],
      takeaway: `Every PR step prevents one named failure, and the honest follow-up is which of them do not run again on push.`,
    },

    // ───────────── 3. OIDC basics ─────────────
    {
      id: 'cicd-oidc',
      title: 'OIDC from GitHub to AWS',
      level: 'core',
      setup: `The workflows hold no AWS access keys. A role is assumed through OIDC federation, and the only GitHub secret is the account ID. The interviewer wants the mechanism and the security argument.`,
      steps: [
        {
          id: 'cicd-oidc-1',
          kind: 'open',
          interviewer: `How does a GitHub Actions job authenticate to AWS here, and why that instead of access keys in secrets?`,
          modelAnswer: "Each deploy workflow sets `permissions: id-token: write`, which lets the job ask GitHub's OIDC issuer for a signed JWT. `aws-actions/configure-aws-credentials` presents that token to STS with `AssumeRoleWithWebIdentity` for `astrix-dev-github-actions-role` and gets temporary credentials, one hour by default.\n\nOn the AWS side Terraform creates an OIDC provider for `token.actions.githubusercontent.com` and a role whose trust policy checks two claims: `aud` must be `sts.amazonaws.com`, and `sub` must match this repository.\n\nWhy not keys: there is nothing long-lived to leak or rotate, the token is minted per job and expires, and the claims give me a policy hook such as only this repo and only these refs. The only GitHub secret is the account ID, which is just a string used to build the role ARN. The residual risk is that whoever can edit a workflow on an allowed ref can mint tokens, so branch protection and CODEOWNERS on workflows are part of AWS security.",
          keyPoints: [
            `id-token: write lets the job request a JWT; it grants nothing else`,
            `STS AssumeRoleWithWebIdentity returns temporary credentials (default one hour in the action)`,
            `Trust policy conditions on aud and sub; sub is the crucial one`,
            `Workflow edit rights equal token minting rights`,
          ],
        },
        {
          id: 'cicd-oidc-2',
          kind: 'oneword',
          bridge: `Good. Now the claim that decides who can assume the role.`,
          interviewer: `Which JWT claim, abbreviated to three letters, carries the repo plus ref, environment or pull_request context?`,
          accepted: [`sub`, `subject`],
          explanation: `The sub (subject) claim. GitHub composes it from the repository and the context: ref:refs/heads/main for a plain push, environment:NAME when the job declares an environment, pull_request for PR events. The trust policy must list the exact forms you intend to allow.`,
        },
        {
          id: 'cicd-oidc-3',
          kind: 'code-fill',
          bridge: `Right. Write the part of the trust policy that pins the role to your repo and branch.`,
          interviewer: `Fill in the condition operator and the claim key.`,
          lang: 'hcl',
          template: `Condition = {
  StringEquals = {
    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
  }
  ___ = {
    "token.actions.githubusercontent.com:___" = [
      "repo:madhur-banger/AstriX:ref:refs/heads/main"
    ]
  }
}`,
          blanks: [[`StringLike`, `StringEquals`], [`sub`]],
          explanation: `StringLike (or StringEquals for an exact value) with the sub claim. Without a sub condition any GitHub repository could assume the role, which is why GitHub and AWS both say to define at least one claim condition.`,
        },
        {
          id: 'cicd-oidc-4',
          kind: 'open',
          bridge: `OK. What does a compromised third-party action do to this model?`,
          interviewer: `Suppose one of the actions in your deploy job is hijacked. What can it do with this role, and what limits it?`,
          modelAnswer: "A hijacked action runs inside the job with whatever credentials the earlier steps exported, so after `configure-aws-credentials` it can use the role. With this policy that is push images to the `astrix-dev-*` ECR repositories, redeploy the one service, run tasks in the cluster with the existing task roles, write and delete in the `astrix-dev-*` buckets, and invalidate CloudFront.\n\nWhat limits it is the role's scoping: ARN prefixes on ECR, ECS and S3, `iam:PassRole` limited to the two task roles, and no IAM or networking creation rights. The SSM read mostly cannot decrypt SecureStrings because the role has no `kms:Decrypt`, though a task it runs with the service's task definition receives the real secrets, so `RunTask` plus `PassRole` is almost as sensitive as reading them.\n\nWhat I would add: pin actions by commit SHA, give `id-token: write` only to the deploy job, and consider a separate narrower task definition for migrations.",
          keyPoints: [
            `Third-party action sees the job's credentials after the auth step`,
            `Blast radius bounded by ARN-prefix scoping and PassRole limits`,
            `RunTask with the service's task definition exposes app secrets to a command override`,
            `Mitigations: SHA pins, job-level id-token, dedicated migration task definition`,
          ],
        },
      ],
      takeaway: `OIDC removes the stored key, not the trust problem: the sub condition, workflow edit rights and the role's scope are what bound the damage.`,
    },

    // ───────────── 4. OIDC debug ─────────────
    {
      id: 'cicd-oidc-debug',
      title: 'Debug: every deploy run fails at Configure AWS credentials',
      level: 'deep',
      setup: `In the run history the backend deploy failed five times out of five and the frontend three times out of three, always at the AWS credentials step with 'Could not assume role with OIDC: The web identity token provided could not be validated'. The repository default sub format is in force.`,
      steps: [
        {
          id: 'cicd-oidc-debug-1',
          kind: 'open',
          interviewer: `All eight deploy runs die at the same step. Where do you start, and what are the candidate causes?`,
          modelAnswer: "I start from evidence, not guesses. First I read the exact error: 'web identity token could not be validated' points at the provider or the trust, as opposed to a permissions error after the role is assumed. Then I list what has to be true for the call to succeed.\n\nOne, the OIDC provider for `token.actions.githubusercontent.com` exists in the target account. In my Terraform it is behind a `create_github_oidc` flag that an operator has to turn on. Two, the role exists with the exact name in the workflow. Three, the role's trust policy accepts the `sub` the job presents. Four, `aud` matches.\n\nI decode what `sub` the job sends: no environment gives `ref:refs/heads/main`, a job with `environment: production` gives `repo:ORG/REPO:environment:production`, a PR gives `repo:ORG/REPO:pull_request`. Then I check CloudTrail for `AssumeRoleWithWebIdentity`, whose error message names the failed condition. I cannot see the AWS account from the repo, so the account-side state is unverified.",
          keyPoints: [
            `Read the error text: validation failure versus permission denied`,
            `Checklist: provider exists, role exists, sub accepted, aud matches`,
            `Know the default sub formats for ref, environment and pull_request`,
            `CloudTrail AssumeRoleWithWebIdentity errors name the failed condition`,
            `Says plainly what cannot be verified from the repo`,
          ],
        },
        {
          id: 'cicd-oidc-debug-2',
          kind: 'code-bug',
          bridge: `You mentioned the trust policy. Here is the real one. Click the line that cannot match the current deploy jobs.`,
          interviewer: `The deploy and rollback jobs declare environment: production. Which line in the trust policy is the problem?`,
          code: {
            lang: 'hcl',
            source: `Condition = {
  StringEquals = {
    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
  }
  StringLike = {
    "token.actions.githubusercontent.com:sub" = [
      "repo:madhur-banger/AstriX:ref:refs/heads/main"
    ]
  }
}`,
            caption: `infra/modules/iam/main.tf, trust policy (trimmed).`,
          },
          bugLines: [7],
          explanation: `The only accepted subject is ref:refs/heads/main. A job that declares an environment presents repo:madhur-banger/AstriX:environment:production instead, and a pull_request job presents repo:madhur-banger/AstriX:pull_request, so all role-assuming jobs are rejected. The comment in the source Terraform says dispatch from main still carries the ref form; that holds only for jobs with no environment.`,
          fixedSource: `Condition = {
  StringEquals = {
    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
  }
  StringLike = {
    "token.actions.githubusercontent.com:sub" = [
      "repo:madhur-banger/AstriX:environment:production",
      "repo:madhur-banger/AstriX:environment:infra-apply"
    ]
  }
}`,
        },
        {
          id: 'cicd-oidc-debug-3',
          kind: 'mcq',
          bridge: `Good catch. But the failures in the log predate the environment lines in the YAML. What does that tell you?`,
          interviewer: `The first failed runs ran before environment: production was added. Which conclusion is justified?`,
          options: [
            { text: `The sub mismatch is the proven cause of every failure`, why: `Wrong: those early runs would have presented the ref form, which the trust accepts, so something else (such as the provider or role not existing in the account) may have failed first.` },
            { text: `The mismatch is provable from code for current jobs, but the earlier failures may have an account-side cause, so I would verify both`, why: `Correct: two layers can fail independently. The code proves the environment mismatch; only the AWS account can confirm whether the provider and role exist.` },
            { text: `The OIDC thumbprint is certainly stale`, why: `Wrong: AWS verifies GitHub's certificate chain with its own trusted CA library and falls back to thumbprints only when needed.` },
            { text: `GitHub must be down, so retry later`, why: `Wrong: eight consecutive failures with the same message is a configuration signal, not an outage.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-oidc-debug-4',
          kind: 'open',
          bridge: `So how do you fix it, and what is the best-practice answer rather than the quick one?`,
          interviewer: `Give me the fix options and the trade-offs. Which would you ship?`,
          modelAnswer: "Three options. First, add the environment subjects to the `StringLike` list: `environment:production` and `environment:infra-apply`. It is tight, and it makes the environment's reviewers and branch rules part of the AWS boundary, but only once those are actually configured.\n\nSecond, customise the `sub` claim template at repo level so every job's subject is predictable. More flexible, more moving parts.\n\nThird, split roles. A read-only plan role trusted for `pull_request` with state read access, and a separate write role for deploys. That is the one I would ship, because PR-triggered code must never obtain deploy credentials, and a plan job on `pull_request` cannot assume a role that trusts only main anyway.\n\nI would verify in a sandbox account or by dispatching against dev, watching the CloudTrail event and ECS events. One more thing to check: GitHub's docs say repositories created after 15 July 2026 emit a different, ID-qualified `sub` format, so I would confirm which format this repo uses before writing the condition.",
          keyPoints: [
            `Option 1: list environment subjects, tight and reviewer-aware`,
            `Option 3: separate plan and deploy roles; PR code never gets deploy rights`,
            `Verify with CloudTrail and a sandbox, not production`,
            `Check which sub format the repo emits (new ID-qualified format for repos created after 2026-07-15)`,
            `[confirm: repo creation date and customization API output]`,
          ],
        },
      ],
      takeaway: `When federation fails, enumerate the layers (provider, role, sub, aud), prove what the code shows, and say what only the cloud account can confirm.`,
    },

    // ───────────── 5. Dockerfile ─────────────
    {
      id: 'cicd-dockerfile',
      title: 'The production Dockerfile',
      level: 'core',
      setup: `backend/Dockerfile is a two-stage build on node:20-alpine: a builder stage with all dependencies and a production stage with only runtime dependencies and compiled output, running as the node user.`,
      steps: [
        {
          id: 'cicd-dockerfile-1',
          kind: 'open',
          interviewer: `Walk me through the Dockerfile and justify each decision.`,
          modelAnswer: "Two stages. The builder copies `package.json` and the lockfile, runs `npm ci` with dev dependencies, copies the source and runs `npm run build`, which compiles TypeScript and copies the SQL migrations into `dist`.\n\nThe production stage starts fresh, sets `NODE_ENV=production`, copies the lockfile again and runs `npm ci --omit=dev`, then copies only `dist` from the builder with `--chown=node:node`. Then `USER node` and `CMD [\"node\", \"dist/index.js\"]` in exec form.\n\nThe reasoning: dependencies install in a layer that only invalidates when the lockfile changes, and source arrives later. The runtime image has no compiler, test runner or source. The process is unprivileged, and because `node_modules` was installed as root and I only chown `dist`, a compromised process cannot rewrite its own dependencies. Exec form makes node PID 1 so it receives SIGTERM for graceful shutdown. What is missing: digest-pinned base images and an SBOM. The `.dockerignore` excludes `.env*` so local secrets cannot be copied into a layer.",
          keyPoints: [
            `Builder has dev deps and compiles; production stage is fresh with --omit=dev`,
            `Lockfile layer before COPY . . for cache; exec-form CMD so node gets SIGTERM`,
            `USER node, node_modules root-owned and read-only to the app`,
            `.dockerignore excludes .env*; no digest pin, no SBOM`,
          ],
        },
        {
          id: 'cicd-dockerfile-2',
          kind: 'code-bug',
          bridge: `Good. Here is a version a teammate proposed. Click the line that defeats your cache argument.`,
          interviewer: `Every source edit is now reinstalling all dependencies in CI. Which line?`,
          code: {
            lang: 'dockerfile',
            source: `FROM node:20-alpine AS builder
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build`,
            caption: `A proposed rewrite of the builder stage.`,
          },
          bugLines: [3],
          explanation: `COPY . . before npm ci means any source change alters the layer's inputs, which invalidates that layer and every later one, including the dependency install. Copy package.json and the lockfile first, run npm ci, and only then copy the rest.`,
          fixedSource: `FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build`,
        },
        {
          id: 'cicd-dockerfile-3',
          kind: 'mcq',
          bridge: `Right. Now a currency question about the base image.`,
          interviewer: `Today is December 2026. What is the status of node:20-alpine and what do you do?`,
          options: [
            { text: `Node 20 is the current LTS; leave it`, why: `Wrong: nodejs.org lists Node 20 as end of life since 2026-03-24, so it no longer gets security fixes.` },
            { text: `End of life since March 2026: move the image and the workflows to a supported LTS (22 or 24), pin the base by digest, and let Dependabot's docker ecosystem propose bumps`, why: `Correct: it is a small, mechanical change that should land as its own PR so a regression is attributable. The source guide says April; nodejs.org says 2026-03-24, so use the official date.` },
            { text: `Only the Alpine tag matters; Node's lifecycle is irrelevant to the image`, why: `Wrong: the Node runtime in the image is exactly what stops receiving patches. A package scanner will not necessarily flag it.` },
            { text: `Switch to node:latest so it never expires`, why: `Wrong: a floating latest can jump to a non-LTS release and makes builds non-reproducible.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-dockerfile-4',
          kind: 'open',
          bridge: `Fine. Last one: the health check and the shell.`,
          interviewer: `There is no HEALTHCHECK in the Dockerfile and no curl in the image. How does the platform check health, and why exec-form CMD?`,
          modelAnswer: "Health checking lives in ECS and the ALB, not in the image. The task definition defines a container health check that runs BusyBox `wget --spider` against `/health`, which Alpine ships, so I do not need curl. The ALB target group checks the same path with its own thresholds.\n\nExec form matters for signals. With `CMD [\"node\", \"dist/index.js\"]`, node is PID 1 and receives SIGTERM directly when ECS stops the task. The app handles it: stop accepting connections, drain in-flight requests, close the Postgres pool and Redis, and force exit after ten seconds. Shell form would wrap the command in `/bin/sh -c`, and the shell does not forward signals, so the app would be SIGKILLed after the stop timeout instead of draining. ECS's default stop timeout is 30 seconds on Fargate, up to 120.\n\nOne caveat: node as PID 1 does not reap zombie processes. This app spawns no children, so I left out an init like tini.",
          keyPoints: [
            `Health checks are defined in ECS and the ALB; wget ships with Alpine`,
            `Exec form makes node PID 1 so it gets SIGTERM`,
            `Shell form would not forward signals; ECS stopTimeout default 30 s, max 120 s`,
            `No init process because the app spawns no children`,
          ],
        },
      ],
      takeaway: `Order layers stable-first, discard the toolchain in a later stage, run unprivileged, use exec-form CMD, and keep the base image current and pinned.`,
    },

    // ───────────── 6. Layer cache in CI ─────────────
    {
      id: 'cicd-cache',
      title: 'Layer caching: great locally, weak in CI',
      level: 'core',
      setup: `The Dockerfile orders layers well. The deploy job runs a plain docker build on an ephemeral GitHub-hosted runner, with no BuildKit cache import or export. The interviewer asks whether the ordering actually helps in CI.`,
      steps: [
        {
          id: 'cicd-cache-1',
          kind: 'open',
          interviewer: `Is your layer ordering effective in your pipeline?`,
          modelAnswer: "Locally yes, in CI mostly no. Docker caches each layer by its instruction and the content of its inputs, and a changed layer invalidates every layer after it. So copying `package.json` and the lockfile before `COPY . .` means a source edit reuses the dependency layer. On my laptop that is a big win.\n\nGitHub-hosted runners are ephemeral. Every run starts with an empty Docker cache, so the deploy rebuilds every layer unless I import a cache. I have no `docker/build-push-action`, no `cache-from`, no `cache-to`. The only cache in the pipeline is `actions/setup-node` caching `~/.npm` keyed on the lockfile, which speeds the `npm ci` in verify and PR jobs but not the one inside `docker build`.\n\nThe fix is Buildx with `cache-from: type=gha` and `cache-to: type=gha,mode=max`, or a registry cache in ECR. For a deploy that already waits on a scan loop and a rolling update, the build time is minor. It matters more on PRs, where every push pays for a build plus a Trivy scan.",
          keyPoints: [
            `Layer cache keyed on instruction plus input content; change invalidates descendants`,
            `Ephemeral runners start cold, so ordering helps only within one build`,
            `setup-node caches npm, not the Docker layers`,
            `Buildx with type=gha or a registry cache fixes it; matters most on PRs`,
          ],
        },
        {
          id: 'cicd-cache-2',
          kind: 'code-fill',
          bridge: `Right. Write the cache configuration.`,
          interviewer: `Fill in the two cache settings for the GitHub Actions cache backend that stores all layers.`,
          lang: 'yaml',
          template: `      - uses: docker/build-push-action@v7
        with:
          context: backend
          push: false
          cache-from: type=___
          cache-to: type=gha,mode=___`,
          blanks: [[`gha`], [`max`]],
          explanation: `Docker's docs show cache-from type=gha and cache-to type=gha,mode=max. The default mode is min, which exports only layers of the final image; max also exports intermediate stages, which matters for a multi-stage build like this one. In a real workflow you would also pin the action by commit SHA.`,
        },
        {
          id: 'cicd-cache-3',
          kind: 'mcq',
          bridge: `Good. Any downside to caching builds?`,
          interviewer: `What is the main security or freshness risk of caching a cold-start-free CI build?`,
          options: [
            { text: `A cached FROM layer will not pick up a patched base image until the cache is busted or keyed on the base digest`, why: `Correct: a cache hit can keep serving yesterday's vulnerable base. That is one more argument for digest-pinning the base image and letting Dependabot bump it.` },
            { text: `Caches make the image larger`, why: `Wrong: the cache is build-time state, not part of the image contents.` },
            { text: `Cached builds skip the Dockerfile`, why: `Wrong: BuildKit still evaluates every instruction and reuses only layers whose inputs are unchanged.` },
            { text: `GitHub charges per cache hit`, why: `Wrong: the concern is correctness and freshness, not per-hit billing.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'cicd-cache-4',
          kind: 'open',
          bridge: `What would you do about reproducibility more generally?`,
          interviewer: `Two builds of the same commit a week apart: are they the same image? How would you make them so?`,
          modelAnswer: "Not guaranteed. Both `FROM` lines pin only `node:20-alpine`, a floating tag with no patch version or digest, so a rebuild a week later can pull a different Alpine and Node. `npm ci` pins JavaScript dependencies from the lockfile, but not OS packages or the base.\n\nTo tighten it I would pin the base by digest, `node:22-alpine@sha256:...`, and add Dependabot's docker ecosystem so bumps arrive as reviewable PRs. I would build once per commit and deploy by digest, not by tag. Fully bit-for-bit reproducible images need more, such as fixed timestamps and no network at build, which I do not claim.\n\nThis matters for rollback too. The rollback workflow can rebuild an old commit when its image has aged out of ECR, and that produces a new artifact claiming an old identity: the base image and resolved packages may differ. So I would rather keep more images by age than rebuild.",
          keyPoints: [
            `Floating base tag means same commit, different image`,
            `Digest pin plus Dependabot docker ecosystem`,
            `Deploy by digest; do not claim bit-for-bit reproducibility`,
            `Rebuild-on-rollback creates a new artifact under an old name`,
          ],
        },
      ],
      takeaway: `Layer ordering is a local win and a CI no-op until you export the cache; pin the base image or a cache hit can freeze a vulnerable layer.`,
    },

    // ───────────── 7. Scan gate ─────────────
    {
      id: 'cicd-scan',
      title: 'Scanning: Trivy at PR time, ECR before promotion',
      level: 'core',
      setup: `Trivy scans the locally built image on every PR (CRITICAL and HIGH, ignore-unfixed). The deploy pushes a SHA tag, waits for ECR's scan-on-push, fails on any CRITICAL, and only then retags latest.`,
      steps: [
        {
          id: 'cicd-scan-1',
          kind: 'open',
          interviewer: `Why two scanners? Isn't that redundant?`,
          modelAnswer: "They sit at different points and see different things. Trivy runs on the PR's freshly built local image, so a developer finds out before merge, and it gates on CRITICAL and HIGH with `ignore-unfixed: true` because a CVE with no patch is not actionable. The ECR scan runs after push, in the deploy workflow, as the last gate before the mutable `latest` tag moves, and it only fails on CRITICAL.\n\nECR's basic scanning covers operating-system packages per the ECR docs, while enhanced scanning through Inspector adds language packages and rescans continuously. Trivy covers OS and language packages. So they genuinely disagree, and layering is defence in depth.\n\nBut the asymmetry is arbitrary: stricter at PR time, more lenient and a different tool at deploy time. If I were consolidating I would run Trivy on the exact built image before pushing at both points, so a failing image never reaches the registry, and consider ECR enhanced scanning for continuous rescans of what is deployed.",
          keyPoints: [
            `Trivy pre-merge on the local image; ECR post-push before promotion`,
            `ignore-unfixed removes non-actionable noise but hides unpatched criticals`,
            `ECR basic = OS packages; enhanced (Inspector) = OS plus language, continuous`,
            `Severity asymmetry is real; consolidate on Trivy before push`,
          ],
        },
        {
          id: 'cicd-scan-2',
          kind: 'code-bug',
          bridge: `Good. Here is the polling loop from the deploy workflow. Click the line that makes failures hard to diagnose.`,
          interviewer: `If the call fails for any reason, what does the operator see, and which line causes that?`,
          code: {
            lang: 'bash',
            source: `for i in $(seq 1 30); do
  STATUS=$(aws ecr describe-image-scan-findings \\
    --repository-name "$ECR_REPOSITORY" \\
    --image-id imageTag="$IMAGE_TAG" \\
    --query 'imageScanStatus.status' --output text 2>/dev/null || echo "IN_PROGRESS")
  if [ "$STATUS" = "COMPLETE" ] || [ "$STATUS" = "FAILED" ]; then
    break
  fi
  sleep 10
done`,
            caption: `deploy-backend.yml scan gate (trimmed).`,
          },
          bugLines: [5],
          explanation: `Redirecting stderr to /dev/null and defaulting to IN_PROGRESS turns every API error (including AccessDenied) into 'still scanning'. After five minutes the step reports 'scan did not complete', which hides the real cause. Let stderr through and fail fast on an error that is not ScanNotFoundException.`,
          fixedSource: `for i in $(seq 1 30); do
  STATUS=$(aws ecr describe-image-scan-findings \\
    --repository-name "$ECR_REPOSITORY" \\
    --image-id imageTag="$IMAGE_TAG" \\
    --query 'imageScanStatus.status' --output text) || { echo "scan API call failed"; exit 1; }
  if [ "$STATUS" = "COMPLETE" ] || [ "$STATUS" = "FAILED" ]; then
    break
  fi
  sleep 10
done`,
        },
        {
          id: 'cicd-scan-3',
          kind: 'mcq',
          bridge: `OK. What does ignore-unfixed cost you?`,
          interviewer: `Trivy runs with ignore-unfixed true. What is the real cost?`,
          options: [
            { text: `Nothing, unfixed CVEs are harmless`, why: `Wrong: unpatched does not mean harmless; it means there is no upgrade to apply yet.` },
            { text: `An unpatched CRITICAL stays green with no visible signal, so I would pair it with a scheduled report-only scan`, why: `Correct: it removes non-actionable red builds but also hides risk that may need a mitigation or a base-image swap.` },
            { text: `It makes Trivy skip OS packages`, why: `Wrong: it filters findings that have no fixed version, whatever their package type.` },
            { text: `It disables the exit code`, why: `Wrong: exit-code is a separate input; the gate still fails on fixable CRITICAL and HIGH findings.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-scan-4',
          kind: 'open',
          bridge: `Does a clean scan at deploy time mean the running image stays clean?`,
          interviewer: `A CVE is disclosed two weeks after your deploy. How do you find out which image is affected?`,
          modelAnswer: "I would not, from this pipeline. A scan is a point-in-time check against the database as it was that day. AstriX has no scheduled rescan and no stored SBOM, so a CVE disclosed after deploy is invisible until the next deploy happens to scan again.\n\nWhat I would add, in order of effort. First, ECR enhanced scanning with Inspector, which rescans continuously as new vulnerabilities appear and emits events. Second, a scheduled workflow that runs Trivy against the currently deployed image digest and reports without failing. Third, generate an SBOM per image with `trivy image --format cyclonedx` or syft, keep it per digest, and search it when an advisory lands. That turns 'rescan everything' into a query.\n\nI would also keep the digest of what is actually running in a deploy record, because with a mutable `latest` tag the question 'which image is in production' is otherwise ambiguous.",
          keyPoints: [
            `Scans are point-in-time; no scheduled rescan exists`,
            `ECR enhanced scanning rescans continuously`,
            `Scheduled report-only Trivy on the deployed digest`,
            `SBOM per digest makes advisory response a query; record running digest`,
          ],
        },
      ],
      takeaway: `Scan before pushing, gate consistently, and remember a clean scan is a snapshot: rescans and SBOMs answer the question after disclosure.`,
    },

    // ───────────── 8. Scan debug ─────────────
    {
      id: 'cicd-scan-debug',
      title: 'Debug: the scan gate says the scan did not complete',
      level: 'deep',
      setup: `Suppose OIDC is fixed and the deploy reaches the scan step. After five minutes it fails with 'ECR scan did not complete (status: IN_PROGRESS)'. You can see in the console that the scan finished long ago. The source found that the role policy lists ecr:DescribeImages but not ecr:DescribeImageScanFindings.`,
      steps: [
        {
          id: 'cicd-scan-debug-1',
          kind: 'open',
          interviewer: `The console shows the scan completed in 20 seconds. The workflow says it never did. How do you reason about it?`,
          modelAnswer: "If the scan is complete but the workflow believes it is in progress, the workflow's view of the world is wrong, so I look at how it reads the status. The loop calls `describe-image-scan-findings` with stderr redirected to `/dev/null` and an `|| echo IN_PROGRESS` fallback. That means any error, including an authorization failure, looks identical to a scan still running.\n\nSo the hypothesis is that the call itself fails. I test it by running the same command under the CI role in a controlled place, or by reading CloudTrail for `DescribeImageScanFindings` with an `errorCode` of AccessDenied. The source found by grepping the Terraform that the policy has `ecr:DescribeImages` but no `ecr:DescribeImageScanFindings`. The ECR docs also say the current basic scanning does not return results through `DescribeImages`, so that permission would not have helped anyway.\n\nThe fix is two parts: add the action scoped to the repository ARN, and stop swallowing stderr so the next permission error is reported as one.",
          keyPoints: [
            `Question the observer first: how does the script read status`,
            `Stderr swallowed plus IN_PROGRESS fallback hides AccessDenied`,
            `Confirm via CloudTrail errorCode or by running the call as the role`,
            `Add ecr:DescribeImageScanFindings scoped to the repo; surface errors`,
          ],
        },
        {
          id: 'cicd-scan-debug-2',
          kind: 'code-fill',
          bridge: `Right. Write the missing statement.`,
          interviewer: `Fill in the action and the resource scoping for the new IAM statement.`,
          lang: 'hcl',
          template: `{
  Sid      = "ECRScanFindings"
  Effect   = "Allow"
  Action   = ["ecr:___"]
  Resource = "arn:aws:ecr:us-east-1:\${var.account_id}:repository/___"
}`,
          blanks: [[`DescribeImageScanFindings`], [`astrix-dev-*`, `astrix-dev-backend`]],
          explanation: `DescribeImageScanFindings supports resource-level permissions on the repository, so scope it to astrix-dev-* (matching the other ECR statements) or the single repository name.`,
        },
        {
          id: 'cicd-scan-debug-3',
          kind: 'mcq',
          bridge: `Good. Now the gate's own behaviour.`,
          interviewer: `The workflow fails closed when the scan does not complete. Is that the right default?`,
          options: [
            { text: `No, warn and continue, availability matters most`, why: `Wrong for this gate: continuing means an unscanned image can be promoted, which defeats the control. The earlier behaviour in the older docs was exactly that.` },
            { text: `Yes: the promotion step's whole purpose is to keep an unscanned image away from the mutable tag, and a re-run is cheap`, why: `Correct: fail-closed trades deploy availability for assurance. The cost is that scanner outages block deploys, so the error message must name the real cause.` },
            { text: `Yes, but only because ECR scans never fail`, why: `Wrong: scans can end in FAILED, and the gate treats that as a block too.` },
            { text: `It does not matter, nobody reads the log`, why: `Wrong: the failure message is the only diagnostic the operator gets.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-scan-debug-4',
          kind: 'open',
          bridge: `Last angle: would you even scan in ECR rather than before the push?`,
          interviewer: `Redesign the gate so a failing image never lands in ECR.`,
          modelAnswer: "I would scan before pushing. Build the image on the runner, run Trivy against the local image with `exit-code: 1` on CRITICAL, and only if that passes `docker push` the SHA tag. A failing image never reaches the registry, so there is nothing to clean up, and I do not need a polling loop, a five-minute timeout or an IAM permission to read scan findings.\n\nI used ECR's scan because it is native and needs no extra tool, but the push-first order means failed images accumulate until the lifecycle rule expires them. I would keep ECR scan-on-push enabled as a second opinion, and consider enhanced scanning for continuous rescans.\n\nThe Trivy action itself needs care: pin it by full commit SHA, since its tags were force-pushed to malicious commits in March 2026. With a pinned action, the pre-push scan is simpler, faster to fail, and removes the swallowed-error problem entirely.",
          keyPoints: [
            `Scan locally before push; failing images never reach the registry`,
            `Removes polling loop, timeout and IAM read permission`,
            `Keep ECR scan-on-push as a second opinion`,
            `Pin the Trivy action by commit SHA`,
          ],
        },
      ],
      takeaway: `A gate that hides its own errors is worse than no gate: surface the failure cause, or move the scan before the push.`,
    },

    // ───────────── 9. latest tag ─────────────
    {
      id: 'cicd-latest',
      title: 'The mutable latest tag and the order of promotion',
      level: 'deep',
      setup: `The task definition runs the latest tag and Terraform ignores changes to container_definitions. CI pushes the SHA tag, scans, retags latest, runs migrations, then force-redeploys the service. The workflow comment says latest must never point at an unscanned image because autoscaling can pull it at any moment.`,
      steps: [
        {
          id: 'cicd-latest-1',
          kind: 'open',
          interviewer: `Why SHA tag first and latest only after the scan? And is the ordering fully safe?`,
          modelAnswer: "The task definition runs `latest`, so whatever `latest` points at is what the next started task runs. Pushing the SHA tag first is safe because nothing runs it. Promoting to `latest` after the scan keeps a moving tag from pointing at an unscanned image.\n\nIt is not fully safe. `latest` moves before the migration step. If migrations fail, the service is still on the old image, but `latest` already points at new code, so the next task started with a fresh deployment runs new code against the old schema.\n\nI also want to be careful about the autoscaling claim in my own comment. ECS docs say tags in a task definition are resolved to digests at deployment, and later tasks in the service use those digests, so a scale-out between deployments generally does not re-resolve `latest`. A new deployment, such as a forced one or a replacement after a new revision, does re-resolve it. I have not observed this on my service, so I would check the running tasks' image digest. The safe fix does not depend on that detail anyway: register a revision pinned to the SHA or digest and point the service at it after migrations succeed.",
          keyPoints: [
            `SHA tag safe to push early; latest promoted after scan`,
            `Remaining gap: latest moves before migrations`,
            `ECS resolves tags to digests at deployment (versionConsistency); autoscaling exposure is narrower than the comment says`,
            `Fix: SHA or digest pinned task definition revision after migration`,
            `[confirm: check describe-tasks imageDigest on the real service before asserting ECS behaviour]`,
          ],
        },
        {
          id: 'cicd-latest-2',
          kind: 'oneword',
          bridge: `Good. What identifies image content in an immutable way?`,
          interviewer: `A reference like repo@sha256:abc... pins content, so a tag cannot be moved under you. What is that sha256 value called? One word.`,
          accepted: [`digest`, `image digest`, `content digest`],
          explanation: `The image digest. Unlike a tag it is derived from the manifest content, so the same digest always means the same bytes. Deploying by digest, or by a task definition revision containing the digest, makes what runs auditable.`,
        },
        {
          id: 'cicd-latest-3',
          kind: 'mcq',
          bridge: `Right. Suppose you turn on ECR tag immutability.`,
          interviewer: `The ECR repository is MUTABLE outside prod. You set it to IMMUTABLE. What breaks in the current workflow, and what is the escape hatch?`,
          options: [
            { text: `Nothing breaks, immutability only affects pulls`, why: `Wrong: ECR returns ImageTagAlreadyExistsException when you push a tag that already exists.` },
            { text: `The second push of latest fails with ImageTagAlreadyExistsException; either stop using a moving tag (preferred) or use IMMUTABLE_WITH_EXCLUSION to leave only latest mutable`, why: `Correct: the ECR docs describe both the error and exclusion filters. Moving to SHA-pinned revisions removes the need for a moving tag at all.` },
            { text: `Only the SHA tag fails because it is longer`, why: `Wrong: each SHA is new, so it pushes fine; the moving latest tag is what collides.` },
            { text: `ECR silently ignores the second push`, why: `Wrong: it returns an error, which fails the workflow step.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-latest-4',
          kind: 'open',
          bridge: `Design the version without latest.`,
          interviewer: `Sketch the deploy that removes latest and fixes the migration ordering. What changes in Terraform ownership?`,
          modelAnswer: "The deploy pushes the SHA-tagged image, captures its digest, and scans it. Then it registers a new task definition revision whose image is `repo@sha256:...`. The migration task runs from that revision with the command overridden, and checks the exit code. Only then does it call `update-service --task-definition <that revision>` and wait. If the migration fails, the service still points at the old revision, and nothing mutable moved.\n\nIn a rollback, I register or reuse a revision with the old digest and update the service to it, which is a real re-point and not a rebuild.\n\nTerraform ownership: today `ignore_changes = [container_definitions]` lets CI own the image, but it also hides any other drift in the container definition, like health checks or the secrets list. The cleaner split is for CI to render the full task definition from a template in git and register it, or for Terraform to own everything except the image, set via a variable. I would accept the one-time cost of changing that rather than keep a hidden trap.",
          keyPoints: [
            `Digest-pinned revision registered per deploy`,
            `Migrate from that revision, then update-service --task-definition`,
            `Failure before update-service leaves the service untouched`,
            `Resolve the ignore_changes trade-off deliberately`,
          ],
          code: {
            lang: 'bash',
            source: `NEW_TD_ARN=$(aws ecs register-task-definition --cli-input-json "$RENDERED_TD" \\
  --query 'taskDefinition.taskDefinitionArn' --output text)
# run migration task from $NEW_TD_ARN, check exit code, then:
aws ecs update-service --cluster "$ECS_CLUSTER" --service "$ECS_SERVICE" \\
  --task-definition "$NEW_TD_ARN"`,
            caption: `Schematic: register, migrate from the new revision, then point the service at it.`,
          },
        },
      ],
      takeaway: `Order mutations so that nothing irreversible happens before the step that can fail, and deploy a specific revision by digest rather than a moving tag.`,
    },

    // ───────────── 10. Migrations ─────────────
    {
      id: 'cicd-migrate',
      title: 'Migrations as a one-off ECS task',
      level: 'core',
      setup: `Migrations run as a separate Fargate task using the service's own task definition and network, with the command overridden to node dist/db/migrate.js. The workflow waits for the task to stop and fails the deploy on a non-zero exit code before touching the service.`,
      steps: [
        {
          id: 'cicd-migrate-1',
          kind: 'open',
          interviewer: `Why run migrations as a separate ECS task rather than on app start, or from the GitHub runner?`,
          modelAnswer: "Three reasons for a one-off task over migrate-on-start. With several tasks booting at once, running the migrator in every container makes them race. A failed migration should fail the deploy cleanly, not crash-loop new tasks. And a dedicated step runs exactly once per deploy.\n\nAnd over the GitHub runner: the database and Redis are reachable from the app's private subnets with credentials injected from SSM. A runner has neither the network path nor the credentials, and I would not want database credentials in GitHub.\n\nSo the workflow calls `describe-services` for the task definition and network configuration, runs `ecs run-task` on Fargate with `node dist/db/migrate.js`, waits with `ecs wait tasks-stopped`, and reads the container exit code. The migrator is drizzle's runtime migrator, not drizzle-kit, which is a devDependency absent from the image, and it seeds the RBAC roles afterwards.\n\nThe cost: it shares the app's task definition and task role, broader than a migrator needs, and there is no lock against two concurrent runs.",
          keyPoints: [
            `Avoids N-way race and crash-loops on failure`,
            `Runs where the DB network path and secrets already exist`,
            `Runtime migrator in the image; drizzle-kit is dev-only`,
            `Costs: shared task role and no concurrency guard`,
          ],
        },
        {
          id: 'cicd-migrate-2',
          kind: 'code-bug',
          bridge: `Good. Here is a rewritten ordering from a pull request. Click the line that breaks the guarantee.`,
          interviewer: `What guarantee does this reordering break, and which line?`,
          code: {
            lang: 'yaml',
            source: `      - name: Update ECS service
        run: aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --force-new-deployment

      - name: Run database migrations and seed
        run: node-migration-task.sh

      - name: Wait for service stability
        run: aws ecs wait services-stable --cluster $ECS_CLUSTER --services $ECS_SERVICE`,
            caption: `Proposed step order.`,
          },
          bugLines: [2],
          explanation: `The service update now starts new tasks before the schema has moved, so new code can serve traffic against the old schema, and a failed migration no longer stops the rollout. Migrations must finish with exit code 0 before update-service.`,
          fixedSource: `      - name: Run database migrations and seed
        run: node-migration-task.sh

      - name: Update ECS service
        run: aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --force-new-deployment

      - name: Wait for service stability
        run: aws ecs wait services-stable --cluster $ECS_CLUSTER --services $ECS_SERVICE`,
        },
        {
          id: 'cicd-migrate-3',
          kind: 'mcq',
          bridge: `Right. Now what has to be true of the migration itself.`,
          interviewer: `During the rolling update, old and new tasks serve traffic against the migrated schema. What must be true?`,
          options: [
            { text: `Migrations can drop and rename freely because old tasks stop quickly`, why: `Wrong: old tasks keep serving until the new ones are healthy, so a rename or drop breaks them mid-rollout.` },
            { text: `Migrations must be backward compatible (expand/contract): both the previous and the next code version must work on the live schema`, why: `Correct: rolling deploys and rollbacks both put old code against new schema, so destructive changes must be split across deploys.` },
            { text: `Only the new code needs to work`, why: `Wrong: the old version is still serving, and a rollback will put it back.` },
            { text: `Drizzle automatically makes migrations backward compatible`, why: `Wrong: the migrator applies SQL; compatibility is a review discipline that CI does not enforce here.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-migrate-4',
          kind: 'open',
          bridge: `Concrete example, and then concurrency.`,
          interviewer: `Rename tasks.title to tasks.name safely. Then tell me what stops two deploys running two migrations at once.`,
          modelAnswer: "Three deploys. First, add `name` as a nullable column and deploy code that writes both and reads `title`. Backfill. Second, deploy code that reads `name`. Third, a later deploy drops `title`. Between any two deploys, both the previous and the next code version work against the live schema, and a rollback of one step stays safe.\n\nWhat stops two deploys migrating at once: nothing today. There is no `concurrency` group on the workflow, so two quick merges start two runs, each with its own migration task and `update-service`. I would add `concurrency: { group: deploy-backend, cancel-in-progress: false }`, which queues instead of killing an in-flight rollout. Belt and braces, I would take a Postgres advisory lock inside `migrate.ts` so even a manual run cannot overlap.\n\nOne more migration caveat: drizzle's migrator runs each migration in a transaction, so a statement like `CREATE INDEX CONCURRENTLY` cannot run in it and needs a manual plan. And migrations are forward-only, so rolling code back across a destructive change is unsafe by construction.",
          keyPoints: [
            `Expand, backfill, switch reads, contract in a later deploy`,
            `No concurrency group today; add one with cancel-in-progress false`,
            `Advisory lock in the migrator as a second guard`,
            `CONCURRENTLY and transactions do not mix; no down migrations`,
          ],
          code: {
            lang: 'yaml',
            source: `concurrency:
  group: deploy-backend
  cancel-in-progress: false`,
            caption: `Serialise deploys; queued runs wait instead of cancelling a rollout in flight.`,
          },
        },
      ],
      takeaway: `Migrate once, before the rollout, from the place that can reach the database, and write every migration so old and new code both survive it.`,
    },

    // ───────────── 11. Rolling + health ─────────────
    {
      id: 'cicd-rolling',
      title: 'Rolling deploys, health checks and graceful shutdown',
      level: 'core',
      setup: `The ECS service runs two Fargate tasks behind an ALB with minimumHealthyPercent 100 and maximumPercent 200, a 60 second health check grace period, a container wget health check and an ALB health check on a deep /health endpoint that pings Postgres and Redis.`,
      steps: [
        {
          id: 'cicd-rolling-1',
          kind: 'open',
          interviewer: `Walk me through the rolling update with desired count 2, minimum 100 and maximum 200. What does the arithmetic allow?`,
          modelAnswer: "Minimum 100 percent of 2 means ECS may not drop below 2 healthy tasks. Maximum 200 percent of 2 means it may run up to 4. So it starts two new tasks alongside the two old ones, waits for the new ones to pass the container health check and the ALB target health check, and only then drains and stops the old ones. The ALB deregistration delay is 30 seconds, and ECS sends SIGTERM to the old tasks.\n\nCapacity never falls below desired, so a broken new version cannot take capacity away from the old one. The cost is headroom for double the tasks briefly, which is cheap on Fargate because you pay per second, plus enough private-subnet IPs.\n\nThe ECS docs say minimum is rounded up and maximum is rounded down, and you must make sure the scheduler can stop or start at least one task. With 2 desired, min 100 and max 200 that holds; min 100 and max 100 would deadlock. The health check grace period of 60 seconds stops ECS from killing a task for failing ALB checks while it is still warming up.",
          keyPoints: [
            `Floor 2 and ceiling 4 tasks for desired 2`,
            `New tasks must pass container and ALB health before old are drained`,
            `Min rounds up, max rounds down; keep room to start or stop one task`,
            `Grace period prevents premature kills during warm-up`,
          ],
        },
        {
          id: 'cicd-rolling-2',
          kind: 'code-fill',
          bridge: `Right. Now the safety net on top of it.`,
          interviewer: `Fill in the Terraform block that makes ECS fail and revert a deployment whose tasks keep failing.`,
          lang: 'hcl',
          template: `deployment_circuit_breaker {
  enable   = true
  ___ = true
}`,
          blanks: [[`rollback`]],
          explanation: `enable turns the breaker on and rollback = true makes ECS revert to the most recent COMPLETED deployment when the deployment is marked FAILED. Per the ECS docs the breaker works only with the rolling-update (ECS) deployment controller, so it cannot be combined with CodeDeploy.`,
        },
        {
          id: 'cicd-rolling-3',
          kind: 'mcq',
          bridge: `Good. How many failures trip it with two desired tasks?`,
          interviewer: `With the default threshold settings and desired count 2, how many failed task launches mark the deployment FAILED?`,
          options: [
            { text: `1, because 50 percent of 2 is 1`, why: `Wrong: the default BOUNDED_PERCENT threshold is clamped to a minimum of 3.` },
            { text: `3, the clamped minimum of the default 50 percent bounded threshold`, why: `Correct: ECS multiplies 50 percent by the desired count, then bounds it to between 3 and 200, so a small service uses 3. By default only consecutive failures count (resetOnHealthyTask is true).` },
            { text: `10, the ECS default for all services`, why: `Wrong: there is no fixed 10; the threshold is derived from the desired count and bounds.` },
            { text: `It never trips with desired count 2`, why: `Wrong: the minimum of 3 still applies; failing tasks eventually trip it.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-rolling-4',
          kind: 'open',
          bridge: `OK. Now your health endpoint.`,
          interviewer: `Your /health pings Postgres and Redis and returns 503 if either fails, and the container health check hits it. What is the failure mode?`,
          modelAnswer: "A deep check used for liveness can turn a partial outage into a full one. If Redis blips, every task fails its container health check, ECS replaces healthy tasks in a loop, and the ALB can have zero targets. The usual guidance is liveness equals process alive and shallow, readiness equals dependencies and deep. Here one endpoint serves both.\n\nI keep the dependency check for the ALB, because routing traffic to a task that cannot reach the database is exactly what target health is for. What I would change is the container-level check that drives task replacement: make it a shallow path, or at least tolerant of one dependency failing for a window.\n\nOn shutdown, the app handles SIGTERM, calls `server.close`, closes the Postgres pool and Redis, and force-exits at ten seconds, inside ECS's 30 second default stop timeout. Idle keep-alive sockets can hold `server.close` open, which the ten-second backstop covers.",
          keyPoints: [
            `Deep liveness check turns a Redis blip into task churn`,
            `Split liveness (shallow) from readiness (deep)`,
            `Keep deep check on the ALB; fix the container check`,
            `Graceful shutdown with a 10 s backstop under the 30 s stop timeout`,
          ],
          code: {
            lang: 'typescript',
            source: `app.get("/livez", (_req, res) => res.status(200).json({ status: "OK" }))
app.get("/health", async (_req, res) => {
  const [pgOk, redisOk] = await Promise.all([pingPostgres(), pingRedis()])
  res.status(pgOk && redisOk ? 200 : 503).json({ postgres: pgOk, redis: redisOk })
})`,
            caption: `Schematic split: shallow /livez for the container check, deep /health for the ALB. pingPostgres and pingRedis are placeholders.`,
          },
        },
      ],
      takeaway: `Rolling deploys are safe because the floor never drops below desired; keep liveness shallow so a dependency blip cannot drive task replacement.`,
    },

    // ───────────── 12. services-stable green ─────────────
    {
      id: 'cicd-stable',
      title: 'Green workflow, old code: the waiter and the circuit breaker',
      level: 'deep',
      setup: `The deploy ends with aws ecs wait services-stable. A teammate says a green deploy proves the new version is serving. The circuit breaker is enabled with rollback.`,
      steps: [
        {
          id: 'cicd-stable-1',
          kind: 'open',
          interviewer: `Can the workflow be green while the new version is not serving? Explain the mechanism.`,
          modelAnswer: "Yes. The `services-stable` waiter polls `describe-services` until the service has exactly one deployment and `runningCount` equals `desiredCount`, every 15 seconds, up to 40 attempts, then exits 255. It does not check which version is running.\n\nIf the new tasks keep failing, the circuit breaker marks that deployment FAILED and, with rollback enabled, reverts to the last COMPLETED deployment. After the rollback settles, the service again has one deployment and the right count, so the waiter succeeds. The workflow goes green even though the release was rejected.\n\nThe fix is a verification step after the wait. Read the primary deployment's `rolloutState` from `describe-services` and fail unless it is COMPLETED, and compare the running image digest or a version endpoint to the SHA I just built. My `/health` endpoint currently returns status and dependency state with no version, so I would add the commit SHA as a build-time environment variable and expose it. A green check should mean the artifact I built is the one answering.",
          keyPoints: [
            `Waiter condition: one deployment and runningCount equals desiredCount; 15 s x 40`,
            `Rollback by the breaker also satisfies the waiter`,
            `Check rolloutState COMPLETED and the running digest or version`,
            `Expose the commit SHA via an endpoint or env var`,
          ],
        },
        {
          id: 'cicd-stable-2',
          kind: 'code-fill',
          bridge: `Good. Write the check.`,
          interviewer: `Fill in the field and value so the step fails when the deployment did not complete.`,
          lang: 'bash',
          template: `STATE=$(aws ecs describe-services --cluster "$ECS_CLUSTER" --services "$ECS_SERVICE" \\
  --query "services[0].deployments[?status=='PRIMARY'] | [0].___" --output text)
[ "$STATE" = "___" ] || { echo "rollout state: $STATE"; exit 1; }`,
          blanks: [[`rolloutState`], [`COMPLETED`]],
          explanation: `describe-services returns rolloutState per deployment (IN_PROGRESS, COMPLETED, FAILED). Requiring COMPLETED on the PRIMARY deployment catches a failed or rolled-back rollout. Pair it with a version or digest comparison to prove which build is live.`,
        },
        {
          id: 'cicd-stable-3',
          kind: 'mcq',
          bridge: `Right. Which failure is outside the breaker entirely?`,
          interviewer: `Which bad release will the circuit breaker not catch?`,
          options: [
            { text: `A release whose tasks crash on startup because a required secret is a CHANGE_ME placeholder`, why: `Caught: the startup guard exits non-zero, tasks never become healthy, and the breaker trips.` },
            { text: `A release that passes health checks but returns wrong data from a business endpoint`, why: `Correct: the breaker counts tasks that fail to start or fail health checks. Behavioural bugs need smoke tests, metrics-based alarms or a canary.` },
            { text: `A release whose image cannot be pulled`, why: `Caught: tasks fail to reach RUNNING, which counts toward the threshold.` },
            { text: `A release that fails the ALB health check`, why: `Caught: ELB health checks are one of the validated checks in the breaker's second stage.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-stable-4',
          kind: 'open',
          bridge: `So what does 'healthy' mean for your deploy, and what would you add?`,
          interviewer: `How do you know a deploy is healthy, and what is your automatic rollback criterion?`,
          modelAnswer: "Today: ECS says the new tasks passed container and ALB health checks and the service is stable. That is a necessary but weak signal, because `/health` proves dependencies answer, not that business paths work.\n\nI would add three things. A post-deploy smoke test hitting a handful of real endpoints, a version check comparing the running SHA to the one I built, and alarms on 5xx rate and p95 latency over a short bake window. The app already exports Prometheus metrics at an authenticated `/metrics` and structured logs go to CloudWatch, but nothing scrapes metrics for deploys yet, so I would need CloudWatch metric filters or a scraper first.\n\nECS can also tie rollback to CloudWatch alarms in addition to the circuit breaker; the docs say the two can be used separately or together, and the deployment fails as soon as either criterion is met. For a two-task service I would use alarms plus the breaker rather than move to CodeDeploy canaries, since a canary without a signal adds mechanism without information.",
          keyPoints: [
            `Stable is not healthy: add smoke test, version check, alarms`,
            `Bake window with 5xx and p95 latency alarms`,
            `ECS supports CloudWatch alarm-based failure alongside the breaker`,
            `Canary needs a metric signal first; metrics are not yet wired to deploys`,
          ],
        },
      ],
      takeaway: `Stable means the service has settled, not that your build is live: verify the artifact identity and a few behaviours after the wait.`,
    },

    // ───────────── 13. Rollback debug ─────────────
    {
      id: 'cicd-rollback-debug',
      title: 'Debug: the rollback workflow goes green and nothing rolls back',
      level: 'deep',
      setup: `rollback.yml checks out a commit, finds or rebuilds the SHA-tagged image, registers a new task definition revision with that image, calls update-service --force-new-deployment and waits for stability. After running it for a bad release, the same bad code is still running.`,
      steps: [
        {
          id: 'cicd-rollback-debug-1',
          kind: 'code-bug',
          interviewer: `The new revision exists and points at the old SHA, yet the service still runs the bad build. Click the line that is wrong or missing.`,
          code: {
            lang: 'bash',
            source: `NEW_TASK_DEF=$(echo $TASK_DEF | jq --arg IMAGE "$IMAGE" '.containerDefinitions[0].image = $IMAGE | del(.taskDefinitionArn, .revision, .status)')
aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service \\
  --cluster $ECS_CLUSTER \\
  --service $ECS_SERVICE \\
  --force-new-deployment`,
            caption: `rollback.yml backend step (trimmed).`,
          },
          bugLines: [3, 6],
          explanation: `update-service is called without --task-definition, so ECS redeploys the service's current revision, which still runs latest. Registering a revision creates it but does not point the service at it, and the register output (the new ARN) is never captured. Pass --task-definition with the new ARN, which also triggers a deployment.`,
          fixedSource: `NEW_TD_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service \\
  --cluster $ECS_CLUSTER \\
  --service $ECS_SERVICE \\
  --task-definition "$NEW_TD_ARN"`,
        },
        {
          id: 'cicd-rollback-debug-2',
          kind: 'open',
          bridge: `Good. Now explain it as you would to the team, and then what breaks even after the fix.`,
          interviewer: `Explain why force-new-deployment alone did not roll back, and what the fix breaks next.`,
          modelAnswer: "A task definition revision is a versioned record; the service points at exactly one. `register-task-definition` adds revision N+1 but the service still references revision N. The AWS CLI docs describe `--force-new-deployment` as starting a new deployment with no service definition changes, for example to pull a newer image under the same tag. So it restarted the same revision, which resolved `latest` again. The `--task-definition` option is the one that changes what runs, and the docs note it triggers a new deployment.\n\nOnce I fix it, a new problem appears. The service is now pinned to a SHA revision. The next run of `deploy-backend.yml` just does `update-service --force-new-deployment`, which keeps running the pinned old SHA, and its migration step uses the service's current task definition, so it would run the old `migrate.js`. Terraform will not repair that because of `ignore_changes` on the container definitions.\n\nThe real fix is for the forward deploy to register its own SHA-pinned revision every time, so rollback and deploy use the same mechanism and nothing drifts.",
          keyPoints: [
            `Revision registered but service not pointed at it`,
            `force-new-deployment redeploys the current revision`,
            `--task-definition changes the revision and triggers a deployment`,
            `Fix exposes the pinned-service trap for later forward deploys; register per deploy`,
          ],
        },
        {
          id: 'cicd-rollback-debug-3',
          kind: 'mcq',
          bridge: `What else is wrong with this workflow as a rollback?`,
          interviewer: `Besides the missing task definition, which is the most serious rollback limitation the workflow does not address?`,
          options: [
            { text: `Migrations are forward-only, so code can be rolled back across a destructive schema change with no way to undo it`, why: `Correct: rolling back code never reverses the database. It is safe only if everything since that commit was additive, which is why expand/contract matters.` },
            { text: `The commit_sha input is a string`, why: `Wrong: a string is fine; the issue is how it is interpolated into shell, which is a separate injection concern.` },
            { text: `ECR cannot store more than one image`, why: `Wrong: ECR stores many; the lifecycle rule keeps the last N, which bounds the one-click window.` },
            { text: `GitHub cannot run two workflows`, why: `Wrong: nothing prevents it; the missing concurrency group is the real gap.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'cicd-rollback-debug-4',
          kind: 'open',
          bridge: `And the frontend side of this workflow?`,
          interviewer: `What does the frontend rollback do differently from the forward deploy, and which differences hurt?`,
          modelAnswer: "The frontend has no artifact store, so rollback checks out the old commit, rebuilds with the current SSM API URL, and runs one `aws s3 sync dist/ s3://bucket/ --delete`. Compared to the forward deploy, four things regress.\n\nNo `Cache-Control` flags, so changed objects lose the one-year immutable and `no-cache` headers. No hashed-assets-first ordering, no `index.html` last. And `--delete` removes every chunk not in the old build, including chunks that open browser tabs still lazy-load, and because CloudFront's SPA fallback returns `index.html` with status 200 for a missing object, the browser receives HTML where it expected JavaScript. It also skips the `verify` job, so it can deploy an old commit that fails lint or tests.\n\nThe safer design keeps each build's output as a versioned prefix or a workflow artifact and promotes by copying that build's `index.html` and unhashed files, leaving hashed chunks in place. S3 versioning is on but no workflow uses it.",
          keyPoints: [
            `Single sync --delete with no cache headers or ordering`,
            `--delete removes chunks open tabs still need`,
            `SPA fallback turns a missing chunk into HTML served as 200`,
            `Promote a stored build's index.html instead of rebuilding`,
          ],
        },
      ],
      takeaway: `A rollback is only real if you tested that the service ends up on the older revision; registering a revision is not deploying it.`,
    },

    // ───────────── 14. Frontend sync ─────────────
    {
      id: 'cicd-frontend',
      title: 'Frontend delivery: three-phase S3 sync and invalidation',
      level: 'core',
      setup: `The frontend is a static Vite build in a private S3 bucket behind CloudFront. The deploy builds with the API URL from SSM, runs three aws s3 sync calls with different Cache-Control headers, then creates a CloudFront invalidation for /*.`,
      steps: [
        {
          id: 'cicd-frontend-1',
          kind: 'open',
          interviewer: `Explain the three syncs, their cache headers and why the order matters.`,
          modelAnswer: "First, `dist/assets` with `public, max-age=31536000, immutable`. Vite puts a content hash in those filenames, so a URL's bytes never change and the browser can cache for a year without revalidating. Second, everything else except HTML, such as files copied from `public/`, with `public, max-age=3600`, because those names are not hashed and can change. Third, the HTML files with `no-cache`, which lets the browser store the file but forces revalidation, because `index.html` is the pointer to the current hashed chunks.\n\nThe order guarantees that when the new `index.html` becomes visible, every chunk it references already exists. Reverse it and a visitor can load a new shell whose chunks 404.\n\nI also never pass `--delete` on a forward deploy, because someone with the previous version open will lazy-load route chunks by their old names. The cost is that the bucket only grows. A lifecycle rule that expires objects under `assets/` after a generous window, say 30 to 90 days, bounds that without risking realistic open tabs.",
          keyPoints: [
            `Hashed assets: one year immutable; public files: one hour; HTML: no-cache`,
            `Assets first, index.html last, so references never dangle`,
            `No --delete on forward deploys: open tabs still request old chunks`,
            `Lifecycle expiry with a long window instead of manual deletion`,
          ],
        },
        {
          id: 'cicd-frontend-2',
          kind: 'code-fill',
          bridge: `Right. Write the sync for the entry points last.`,
          interviewer: `Fill in the include pattern and the cache directive for the final phase.`,
          lang: 'bash',
          template: `aws s3 sync dist/ s3://$S3_BUCKET/ \\
  --exclude "*" --include "___" \\
  --cache-control "___"`,
          blanks: [[`*.html`], [`no-cache`]],
          explanation: `Exclude everything, then include only HTML, uploaded last with no-cache so every navigation revalidates the pointer to the hashed chunks. no-cache still allows storing, unlike no-store.`,
        },
        {
          id: 'cicd-frontend-3',
          kind: 'mcq',
          bridge: `Good. Now the invalidation.`,
          interviewer: `index.html is no-cache. Why still create a /* invalidation, and what does it cost?`,
          options: [
            { text: `CloudFront ignores Cache-Control, so invalidation is the only control`, why: `Wrong: the managed CachingOptimized policy honours origin Cache-Control within its TTL bounds, which is exactly why no-cache helps but is not a guaranteed immediate purge.` },
            { text: `no-cache shortens edge freshness but is not an immediate purge, and unhashed public files may sit at the edge up to an hour; /* is one path and the first 1,000 paths per month are free`, why: `Correct: AWS's pricing page lists 1,000 free paths per month, then $0.005 per path. The step also does not wait for completion, so success can be reported before every edge has purged.` },
            { text: `Invalidations are required before S3 accepts uploads`, why: `Wrong: invalidation is a CloudFront cache operation unrelated to S3 writes.` },
            { text: `Each invalidated object is billed`, why: `Wrong: billing is per path listed, not per object matched (the pricing page's unit is the path).` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-frontend-4',
          kind: 'open',
          bridge: `How does the workflow find the distribution, and what is the catch?`,
          interviewer: `Your workflow looks up the CloudFront distribution and API URL at deploy time. Trade-offs?`,
          modelAnswer: "It runs `aws cloudfront list-distributions` with a JMESPath filter on the origin domain containing the bucket name, and reads `VITE_API_BASE_URL` from an SSM String parameter. The benefit is no repo variable to keep in sync after Terraform recreates a distribution, and the API URL cannot drift from the backend's own SSM values for CORS and cookie domain, which a script writes together.\n\nThe costs: `ListDistributions` cannot be resource-scoped, so that IAM statement uses `Resource: *`. The match is a substring, so a second distribution whose origin contains the bucket name would be picked up if it sorted first. And the workflow's final comment in `infra.yml` still tells operators to set a distribution ID variable that nothing reads, which is a stale instruction.\n\nI would keep the lookup but tighten it to an exact origin domain match, or output the ID from Terraform to SSM and read it from there. Also note `VITE_API_BASE_URL` ships to every browser, so it is public by nature.",
          keyPoints: [
            `Dynamic lookup avoids stale repo variables`,
            `ListDistributions needs Resource star; substring match is loose`,
            `Stale reminder in infra.yml about a variable nothing reads`,
            `VITE_ values are public`,
          ],
        },
      ],
      takeaway: `Upload what the entry point references before the entry point, never delete what old tabs still request, and expect an invalidation to be a nudge rather than a guarantee.`,
    },

    // ───────────── 15. SPA chunk debug ─────────────
    {
      id: 'cicd-spa-debug',
      title: "Debug: Unexpected token '<' after a deploy",
      level: 'deep',
      setup: `After a frontend rollback, users on a long-open tab navigate to a lazy-loaded route and the console shows Uncaught SyntaxError: Unexpected token '<'. The network tab shows a request to /assets/Settings-3f9a1c.js returning status 200 with Content-Type text/html.`,
      steps: [
        {
          id: 'cicd-spa-debug-1',
          kind: 'open',
          interviewer: `Status 200, but the body starts with an angle bracket. Walk me from symptom to cause.`,
          modelAnswer: "A 200 with HTML for a JavaScript URL means the request was served the SPA fallback. This distribution rewrites 403 and 404 responses from S3 to `/index.html` with status 200 so client-side routes work on refresh, and a viewer-request function rewrites extension-less paths. So when the object `/assets/Settings-3f9a1c.js` does not exist in the bucket, S3 returns 403 or 404, CloudFront turns it into `index.html` with 200, and the browser tries to parse HTML as JavaScript.\n\nWhy does the chunk not exist? The tab was loaded from the previous deploy and still references the old hashed name. The rollback workflow ran `aws s3 sync dist/ s3://bucket/ --delete`, which removed every object not in the rolled-back build. The forward deploy deliberately never uses `--delete` for exactly this reason.\n\nI would confirm by listing the key in S3, checking object versions since versioning is enabled, and looking at the CloudFront response headers.",
          keyPoints: [
            `200 plus HTML equals SPA fallback on a missing object`,
            `403/404 mapped to index.html with 200, error TTL 0`,
            `--delete in rollback removed chunks an open tab still needed`,
            `Confirm via S3 key listing and object versions`,
          ],
        },
        {
          id: 'cicd-spa-debug-2',
          kind: 'oneword',
          bridge: `Good. What makes the failure cryptic?`,
          interviewer: `If the SPA fallback were scoped so it did not apply to /assets/*, what HTTP status code would a missing chunk return? Three digits.`,
          accepted: [`404`],
          explanation: `A missing asset should return a real 404. Scoping the fallback to non-asset paths (for example not rewriting /assets/*) makes the failure diagnosable in the network tab instead of surfacing as a syntax error.`,
        },
        {
          id: 'cicd-spa-debug-3',
          kind: 'mcq',
          bridge: `OK. What do you change?`,
          interviewer: `Which combination best prevents recurrence?`,
          options: [
            { text: `Keep --delete and cache index.html for a year`, why: `Wrong: a year-long cached shell makes stale references permanent, and delete still removes needed chunks.` },
            { text: `Reuse the forward deploy's three-phase sync without --delete in rollback, make /assets/* return a true 404, and expire old chunks by age with a lifecycle rule`, why: `Correct: it removes the cause, makes failures legible and bounds storage growth with a window longer than any realistic open tab.` },
            { text: `Disable the SPA fallback entirely`, why: `Wrong: client-side routes would 404 on refresh. The fix is scoping, not removal.` },
            { text: `Tell users to hard refresh`, why: `Wrong: a workaround, not a fix, and the next rollback repeats it.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-spa-debug-4',
          kind: 'open',
          bridge: `And for the users who already have the stale tab?`,
          interviewer: `How do you get a tab with an old shell onto the new version without relying on cached chunks?`,
          modelAnswer: "Give the client a way to notice. The simplest is a small `/version.json` that is `no-cache`, or a version header on API responses, and a check on window focus or on route change. If the version differs from the one baked into the bundle, show a refresh prompt or reload on the next navigation. A Vite dynamic-import failure handler can also catch a chunk load error and reload once.\n\nOn the server side, the backend must stay backward compatible for a window, because the old shell still calls the API with the old contract. That is the same expand-and-contract thinking as database migrations, applied to the API.\n\nI would not chase zero stale tabs. I would keep old chunks for a generous window so most tabs work, and make the rest recover with a single reload.",
          keyPoints: [
            `no-cache version file or API header the client can compare`,
            `Prompt or reload on mismatch; handle dynamic import errors`,
            `Keep the API backward compatible for a window`,
            `Aim for graceful recovery, not zero stale tabs`,
          ],
        },
      ],
      takeaway: `HTML served as JavaScript is nearly always a SPA fallback hiding a missing hashed asset; never delete what an open tab might still request.`,
    },

    // ───────────── 16. Terraform in CI ─────────────
    {
      id: 'cicd-terraform',
      title: 'Terraform in CI: plan on PR, gated apply',
      level: 'core',
      setup: `infra.yml has a validate job (fmt, init -backend=false, validate, tfsec), a plan-on-pr job that posts the plan as a PR comment, and a manual dispatch job that plans to tfplan and applies it in an infra-apply environment. The plan file is deliberately not uploaded as an artifact.`,
      steps: [
        {
          id: 'cicd-terraform-1',
          kind: 'open',
          interviewer: `Explain the Terraform workflow and the decisions behind it.`,
          modelAnswer: "`validate` is static: `terraform fmt -check`, `init -backend=false` so it needs no AWS access, `validate`, and tfsec. `plan-on-pr` runs a real plan on pull requests and posts it as a comment, truncated at 60,000 characters since GitHub's limit is 65,536, so a reviewer sees the blast radius before merging. Apply is manual only: `workflow_dispatch` with an `action` input, in the `infra-apply` environment, planning to `tfplan` and running `apply -auto-approve tfplan` in the same job.\n\nTwo deliberate decisions. Apply from a saved plan, so exactly what was planned is what runs and a stale plan is refused. And no plan artifact: a binary plan embeds resolved values, including SecureString contents and anything marked sensitive, and workflow artifacts are readable by anyone with read access, which here is everyone because the repository is public.\n\nState is in S3 with DynamoDB locking and encryption, so concurrent applies serialise. Honest caveats: the environment has no reviewers, so the gate is not real yet, and the PR plan job has wiring problems I can name.",
          keyPoints: [
            `Static validate without backend; plan comment on PR; manual apply`,
            `Apply a saved plan; -auto-approve is acceptable only after a reviewed plan`,
            `Plan file not uploaded: embeds secrets; public repo artifacts readable`,
            `Remote state with locking; the environment gate is currently empty`,
          ],
        },
        {
          id: 'cicd-terraform-2',
          kind: 'code-bug',
          bridge: `Good. Here is the plan step from the PR job. Click the line that lets a failed plan look green.`,
          interviewer: `A terraform plan fails, but the step shows success and the PR comment gets a green check. Which line?`,
          code: {
            lang: 'yaml',
            source: `      - name: Terraform Plan
        id: plan
        run: |
          terraform plan -no-color -input=false 2>&1 | tee /tmp/plan_output.txt
        continue-on-error: true`,
            caption: `infra.yml plan-on-pr step.`,
          },
          bugLines: [4],
          explanation: `GitHub's default shell on Linux is bash -e {0}, without pipefail, so a pipeline's exit status is that of its last command, tee, which succeeds. The failed plan is masked. Set shell: bash (which GitHub runs as bash --noprofile --norc -eo pipefail {0}) or add set -o pipefail.`,
          fixedSource: `      - name: Terraform Plan
        id: plan
        shell: bash
        run: |
          terraform plan -no-color -input=false 2>&1 | tee /tmp/plan_output.txt
        continue-on-error: true`,
        },
        {
          id: 'cicd-terraform-3',
          kind: 'mcq',
          bridge: `Right. A second problem in the same job.`,
          interviewer: `plan-on-pr uses configure-aws-credentials with the same role. What else prevents it from working as written?`,
          options: [
            { text: `A pull_request job presents sub repo:ORG/REPO:pull_request, which the trust policy (main ref only) does not accept, and the role also lacks Terraform state permissions`, why: `Correct: both are provable from the code. The fix is a separate read-only plan role trusted for pull_request, scoped to state read and resource reads.` },
            { text: `Terraform cannot run on pull requests`, why: `Wrong: running plan on PRs is standard; the trust and permissions are the issue.` },
            { text: `The plan comment is too long`, why: `Wrong: the script truncates at 60,000 characters, under GitHub's limit.` },
            { text: `Pull requests never have id-token write`, why: `Wrong: the workflow grants id-token: write; a fork PR would not get it, but the trust mismatch applies regardless.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'cicd-terraform-4',
          kind: 'open',
          bridge: `Last: drift and separation of duties.`,
          interviewer: `How would you detect drift, and how would you split plan and apply properly?`,
          modelAnswer: "For drift, a scheduled workflow runs `terraform plan -detailed-exitcode`. Exit code 2 means there is a non-empty diff, which I turn into an alert or issue. Someone changing a resource in the console shows up as an unexpected diff. I do not have that today.\n\nFor separation: a read-only plan role trusted for pull requests, with state read and describe permissions only, and a distinct apply role trusted only through the `infra-apply` environment, whose required reviewers and branch rule make the human gate real. The ideal split is plan job, approval, apply job consuming the saved plan, but that moves a secret-bearing file across a job boundary, which means an encrypted artifact or object store. I chose a single job for now to avoid that, and accept that the reviewer approves before the plan is read in the log.\n\nAlso worth saying: `-auto-approve` is not unsafe when it applies a reviewed saved plan; it is unsafe when it applies a fresh plan nobody read.",
          keyPoints: [
            `Scheduled plan with -detailed-exitcode; exit 2 means drift`,
            `Plan role (read, pull_request) separate from apply role (environment)`,
            `Cross-job plan needs an encrypted store because plans embed secrets`,
            `auto-approve is about whether the plan was reviewed`,
          ],
        },
      ],
      takeaway: `Pipe failures hide in bash without pipefail, and a plan comment is only trustworthy if the job can really assume a role and report its own failure.`,
    },

    // ───────────── 17. Actions security ─────────────
    {
      id: 'cicd-actions-sec',
      title: 'GitHub Actions security mistakes in the workflows',
      level: 'deep',
      setup: `A reviewer scans the workflows and finds expression injection in rollback.yml, workflow-level id-token write, tag-pinned third-party actions, no concurrency or timeouts. The interviewer wants you to name them and fix them.`,
      steps: [
        {
          id: 'cicd-actions-sec-1',
          kind: 'code-bug',
          interviewer: `This is the validation step meant to protect later steps from a bad commit_sha input. Click the line that is itself injectable.`,
          code: {
            lang: 'yaml',
            source: `      - name: Check commit_sha looks like a git SHA
        run: |
          if ! [[ "\${{ inputs.commit_sha }}" =~ ^[0-9a-f]{7,40}$ ]]; then
            echo "commit_sha must be a hex SHA"
            exit 1
          fi`,
            caption: `rollback.yml validate-input (trimmed).`,
          },
          bugLines: [3],
          explanation: `GitHub expands the expression before bash runs, so the input is spliced into the script text. A value containing a quote and a command executes in this step. The documented safe pattern is to assign the expression to an environment variable and reference the quoted variable in the script.`,
          fixedSource: `      - name: Check commit_sha looks like a git SHA
        env:
          COMMIT_SHA: \${{ inputs.commit_sha }}
        run: |
          if ! [[ "$COMMIT_SHA" =~ ^[0-9a-f]{7,40}$ ]]; then
            echo "commit_sha must be a hex SHA"
            exit 1
          fi`,
        },
        {
          id: 'cicd-actions-sec-2',
          kind: 'open',
          bridge: `Good. Name the others and rank them.`,
          interviewer: `What other GitHub Actions security mistakes exist in your workflows, and what is the blast radius of each?`,
          modelAnswer: "Three concrete ones beyond the injection. First, `permissions` granularity: `id-token: write` is declared at workflow level, so even the `verify` job, which runs `npm ci` over thousands of transitive packages, could request an OIDC token. A malicious install script in a dependency could do that. It belongs on the deploy job only, with `contents: read` as the workflow default.\n\nSecond, third-party actions pinned to tags: `gitleaks-action@v2`, `tfsec-action@v1.0.3`, `trivy-action`, and others. Tags can be moved. GitHub's own hardening guide says to pin to a full-length commit SHA. Third, no `timeout-minutes` and no `concurrency`, so a hung job runs for the platform default and overlapping deploys can race.\n\nOn the positive side, I use `pull_request` and not `pull_request_target`, the repo default token is read-only, plan files are not uploaded, and PR code gets no secrets. The injection is small in blast radius because only write-access users can dispatch the workflow, but the same text-splicing appears in later credentialed steps that rely on that validation passing.",
          keyPoints: [
            `Job-level permissions: id-token only on the deploy job`,
            `Pin third-party actions to full commit SHAs`,
            `Add timeout-minutes and concurrency`,
            `Positives: pull_request not pull_request_target, read-only default token`,
          ],
        },
        {
          id: 'cicd-actions-sec-3',
          kind: 'code-fill',
          bridge: `Write the permissions layout you would ship.`,
          interviewer: `Fill in the workflow default and the job-level grant so only the deploy job can mint an OIDC token.`,
          lang: 'yaml',
          template: `permissions:
  contents: ___

jobs:
  deploy:
    needs: verify
    permissions:
      contents: read
      id-token: ___`,
          blanks: [[`read`], [`write`]],
          explanation: `Default the workflow to contents: read, then raise only the deploy job. Per GitHub's docs, once any permission is specified the unspecified ones become none, so the verify job inherits no id-token at all.`,
        },
        {
          id: 'cicd-actions-sec-4',
          kind: 'open',
          bridge: `Can a dependency in npm ci really reach the OIDC token?`,
          interviewer: `Can an install script in verify actually steal the token, and how would you reduce that?`,
          modelAnswer: "Yes, in principle. Install scripts run with the job's environment. The OIDC token is not sitting in an environment variable; it is fetched on request from a runtime URL using a request token that exists when `id-token: write` is granted. So a malicious postinstall script that knows that mechanism can ask for a token. That is why the permission should not be on jobs that run untrusted install scripts.\n\nMitigations in order: remove `id-token` from `verify`; consider `npm ci --ignore-scripts` in CI, which is not the default, after testing that nothing here needs a postinstall binary; keep the lockfile and review grouped Dependabot PRs rather than rubber-stamping them; and scope the role so a minted token has a bounded blast radius. Also `npm audit signatures` can verify registry provenance for packages that publish it. I would call these layers, not guarantees: a legitimately published but malicious new version still needs human review.",
          keyPoints: [
            `Install scripts run in the job; token fetched on request when id-token write exists`,
            `Remove id-token from verify`,
            `Consider --ignore-scripts after testing; npm ci does not set it`,
            `Layered: lockfile, review, audit signatures, narrow role`,
            `[confirm: whether any dependency needs a postinstall step before enabling ignore-scripts]`,
          ],
        },
      ],
      takeaway: `Pass untrusted values through env, pin third-party code by SHA, and grant id-token write to the one job that needs it.`,
    },

    // ───────────── 18. Supply chain ─────────────
    {
      id: 'cicd-supply-chain',
      title: 'Supply chain: what exists and what is missing',
      level: 'deep',
      setup: `Present: gitleaks, npm audit, Trivy, ECR scan, tfsec, Dependabot, lockfiles, OIDC, a non-root multi-stage image. Absent: SAST, SBOM, signing or provenance, SHA-pinned actions, a docker Dependabot entry, pre-commit hooks, a committed Terraform lock file.`,
      steps: [
        {
          id: 'cicd-supply-chain-1',
          kind: 'open',
          interviewer: `Where is the supply-chain story weakest, and in what order would you fix it?`,
          modelAnswer: "What exists is decent for a small project and mostly about detection. What is missing is mostly integrity. Third-party actions are pinned to tags, so a moved tag runs attacker code with my job's credentials. There is no SBOM, no signing and no provenance, so I cannot answer which components are in the running image or whether my pipeline built it. No SAST. The base image is a floating tag and Dependabot does not watch Dockerfiles. The Terraform provider lock file is gitignored, so provider hashes are not pinned. No pre-commit hooks, so secrets are caught only after a push.\n\nMy fix order. One, unbreak the scanners: the Trivy action reference does not resolve and the deploy role cannot read scan findings. Two, pin actions by full SHA and let Dependabot's github-actions ecosystem propose updates. Three, digest-pin the base image and add the docker ecosystem. Four, CodeQL. Five, an SBOM and cosign signing. Six, commit `.terraform.lock.hcl`.\n\nI put broken controls first because a control that always fails or never runs is worse than an honest gap.",
          keyPoints: [
            `Detection exists; integrity controls are missing`,
            `Order: fix broken scanners, SHA pins, digest pin plus docker ecosystem, CodeQL, SBOM and signing`,
            `Commit the Terraform lock file`,
            `Broken controls first because they give false assurance`,
          ],
        },
        {
          id: 'cicd-supply-chain-2',
          kind: 'mcq',
          bridge: `Right. Why SHA pins, concretely?`,
          interviewer: `In March 2025 tj-actions/changed-files had its version tags repointed to a malicious commit (CVE-2025-30066). What does SHA pinning protect against?`,
          options: [
            { text: `Any malicious new release, including one published legitimately by a maintainer`, why: `Wrong: a pin to a SHA runs that exact commit. A malicious version you deliberately upgrade to still needs review.` },
            { text: `Tag movement and rewritten history: a full-length SHA is immutable, so the code that ran yesterday is the code that runs today`, why: `Correct: that is the guidance in GitHub's secure-use docs and the lesson of the tj-actions and Trivy tag compromises. It does not replace reviewing updates.` },
            { text: `Vulnerabilities in the action's own dependencies`, why: `Wrong: those still ship inside the pinned commit.` },
            { text: `Leaked secrets in workflow logs`, why: `Wrong: unrelated; log masking and secret hygiene handle that.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-supply-chain-3',
          kind: 'oneword',
          bridge: `OK. The inventory artifact.`,
          interviewer: `What does the acronym SBOM stand for? Give the first word of the full name.`,
          accepted: [`software`, `software bill of materials`],
          explanation: `Software Bill of Materials: a machine-readable inventory of the components in an artifact (SPDX or CycloneDX). When a new CVE drops you query stored SBOMs per image digest instead of rescanning everything.`,
        },
        {
          id: 'cicd-supply-chain-4',
          kind: 'open',
          bridge: `Now sketch signing and provenance.`,
          interviewer: `How would you add an SBOM and image signing to the deploy, and what would a signature let you enforce?`,
          modelAnswer: "After building and scanning the image, generate a CycloneDX SBOM with Trivy or syft against the image, attach it to the run, and store it per digest. Then sign the image digest with cosign in keyless mode. Keyless uses the job's GitHub OIDC identity: cosign gets a short-lived certificate from Sigstore's Fulcio tied to that identity and records the signature in the Rekor transparency log, so there is no long-lived signing key to guard. The job needs `id-token: write`, which the deploy job already has.\n\nWhat a signature lets me enforce depends on the platform. ECS has no native admission control for image signatures, so on this stack I would verify with `cosign verify` as a pipeline step before registering the task definition, checking the identity is my repository's workflow. On Kubernetes I would use an admission policy such as Kyverno. SLSA-style provenance adds an attestation of which workflow built which commit into which digest.\n\nI would sign the digest, not the tag, since a tag can move. This is a design I have not built; today the only integrity link is that the SHA tag was pushed by the CI role.",
          keyPoints: [
            `SBOM via trivy or syft, stored per digest`,
            `cosign keyless: OIDC identity, Fulcio certificate, Rekor log`,
            `Verify in the pipeline since ECS has no native admission`,
            `Sign digests, not tags; stated as design, not built`,
          ],
          code: {
            lang: 'yaml',
            source: `      - name: Generate SBOM
        run: trivy image --format cyclonedx --output sbom.cdx.json "$IMAGE_URI"

      - name: Sign image digest (keyless)
        run: cosign sign --yes "$ECR_REGISTRY/$ECR_REPOSITORY@$DIGEST"`,
            caption: `Schematic only: not in the repo today. Pin both tools' install actions by SHA.`,
          },
        },
      ],
      takeaway: `Detection tells you what is wrong; integrity controls (pins, SBOMs, signatures) tell you what you actually ran. Fix the broken scanners before adding new ones.`,
    },

    // ───────────── 19. Trivy pin debug ─────────────
    {
      id: 'cicd-trivy-debug',
      title: 'Debug: every PR backend check is red on Unable to resolve action',
      level: 'deep',
      setup: `Every PR and Dependabot PR fails Backend Build Check at the Trivy step with: Unable to resolve action aquasecurity/trivy-action@0.24.0, unable to find version 0.24.0. The step has exit-code 1, so it is a hard gate. The workflow had not changed.`,
      steps: [
        {
          id: 'cicd-trivy-debug-1',
          kind: 'open',
          interviewer: `Nothing in our YAML changed, but a pinned version vanished. What are the hypotheses and how do you test them?`,
          modelAnswer: "The error says GitHub cannot resolve that ref in the action's repository, so the question is what happened to the ref, not our file. Hypotheses: the tag was deleted, renamed or moved; the repository changed its tag format; or something on our side such as a typo. I test by listing the upstream tags with `gh api repos/aquasecurity/trivy-action/tags` or the releases page. That is read-only.\n\nWhat I would find, per Aqua's advisory GHSA-69fq-xp46-6x23 from March 2026: attackers used compromised credentials to force-push 76 of 77 `trivy-action` version tags to malicious commits, and afterwards the original `0.x` tags were deleted and republished with a `v` prefix, such as `v0.34.0`. v0.35.0 was unaffected thanks to GitHub's immutable releases. So an unresolvable `0.24.0` is consistent with that cleanup. I have not confirmed it against the live tag list, so I would verify before claiming it.\n\nTwo lessons. This is the tag-moving risk made real: a pinned tag would have run malicious code in that window, if the job ran then. And a hard gate on a third-party ref is a single point of failure.",
          keyPoints: [
            `Treat it as an upstream ref problem; list tags read-only`,
            `Advisory: tags force-pushed, then 0.x tags deleted and republished with v prefix`,
            `v0.35.0 unaffected (immutable releases)`,
            `Say what is unverified; lesson is pin by SHA`,
            `[confirm: list upstream tags before stating the cause as fact]`,
          ],
        },
        {
          id: 'cicd-trivy-debug-2',
          kind: 'code-fill',
          bridge: `Right. Write the fix.`,
          interviewer: `Fill in the reference form that cannot be moved, and the comment convention that keeps it readable.`,
          lang: 'yaml',
          template: `      - name: Scan image for vulnerabilities
        uses: aquasecurity/trivy-action@<full-length-___>  # v0.35.0
        with:
          image-ref: astrix-backend:pr-\${{ github.event.pull_request.number }}
          severity: CRITICAL,HIGH
          exit-code: '1'
          ignore-unfixed: true`,
          blanks: [[`commit SHA`, `commit sha`, `sha`, `SHA`, `commit hash`]],
          explanation: `A full-length commit SHA is immutable; the trailing comment records the human-readable version so reviewers and Dependabot's github-actions ecosystem can reason about updates. Look the SHA up from the action's own repository, not a fork.`,
        },
        {
          id: 'cicd-trivy-debug-3',
          kind: 'mcq',
          bridge: `Good. Now the process question.`,
          interviewer: `While the scanner action is unresolvable, a teammate proposes setting continue-on-error to true on the step so PRs can merge. Your response?`,
          options: [
            { text: `Do it; a broken scanner is not our problem`, why: `Wrong: a gate that always passes reports assurance it does not have. Do it only as an explicit, time-boxed exception that is visible and tracked.` },
            { text: `Fix the reference first (a one-line change), prove it in a PR, and if a temporary bypass is unavoidable, make it visible and expiring rather than silent`, why: `Correct: restoring the control is cheap, and a silent bypass tends to become permanent.` },
            { text: `Delete the scan step, since ECR scans anyway`, why: `Wrong: ECR's basic scan covers OS packages only, and it runs after the push, not before merge.` },
            { text: `Pin to latest so it always resolves`, why: `Wrong: moving refs are precisely the exposure that made this incident possible.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-trivy-debug-4',
          kind: 'open',
          bridge: `What about the other Dependabot failure you saw?`,
          interviewer: `The same PRs also fail Terraform init for the AWS provider. Connect the two and tell me what the failing PRs say about the pipeline.`,
          modelAnswer: "The Terraform failure is independent: a Dependabot PR bumps the provider constraint to `~> 6.75` in the environment, while a module still says `~> 5.0`, so `init` finds no release satisfying both. That is a real consistency bug between module and environment constraints, which I would fix by aligning constraints and committing the lock file.\n\nWhat they have in common is what the pipeline tells me. Two different red checks mean automated dependency PRs cannot be merged on green, so updates either pile up or get merged unverified. And since `main` has no required checks, red is advisory, which makes the red state worse because it trains people to ignore it.\n\nSo the order of work is: restore a green baseline, make required checks enforced, then reintroduce auto-merge only for patch updates under a strong test suite. The backend gate of 90 and 85 coverage with real Postgres and Redis in testcontainers gives real confidence for patch bumps; the frontend has tests but no threshold.",
          keyPoints: [
            `Provider constraint conflict between module and environment`,
            `Two red checks block Dependabot merges`,
            `Advisory red checks teach people to ignore red`,
            `Green baseline first, then required checks, then selective auto-merge`,
          ],
        },
      ],
      takeaway: `An unresolvable pinned ref is an upstream event to investigate read-only, and the durable answer is a SHA pin plus a green baseline before any bypass.`,
    },

    // ───────────── 20. Governance ─────────────
    {
      id: 'cicd-governance',
      title: 'CODEOWNERS, environments and branch protection',
      level: 'core',
      setup: `CODEOWNERS lists one owner for everything and repeats it for /infra/, /.github/workflows/ and backend/Dockerfile. When the source checked, main had no branch protection or rulesets and the Production environment had no rules.`,
      steps: [
        {
          id: 'cicd-governance-1',
          kind: 'open',
          interviewer: `Does your CODEOWNERS file protect the repository?`,
          modelAnswer: "On its own, no. CODEOWNERS maps paths to people who get review requests. It becomes a gate only when a branch protection rule or ruleset turns on 'Require review from Code Owners', and then approval from any one listed owner for a matching file satisfies it. When I checked, `main` had no protection and no rulesets, so the file is advisory.\n\nAlso, with a single owner for everything, the file expresses intent that infra and pipeline changes deserve scrutiny, not separation of duties. GitHub does not let an author approve their own pull request, so under a code-owner rule a solo maintainer needs a second reviewer or an admin bypass.\n\nWhat I would do: a ruleset on `main` requiring the PR checks (secret scan, backend, frontend, Terraform validate), a review, up-to-date branches and no force pushes; a second owner for infra and workflows; and add `backend/src/db/migrations/` to CODEOWNERS because those changes hit production data. Workflow files matter most, because they are the control plane for AWS access.",
          keyPoints: [
            `CODEOWNERS requests review; enforcement needs branch protection or a ruleset`,
            `Any one owner approval satisfies the rule`,
            `Solo owner cannot self-approve; need a second reviewer or bypass`,
            `Add migrations path; workflows are the AWS control plane`,
            `[confirm: re-check protection and rulesets via gh api before asserting current state]`,
          ],
        },
        {
          id: 'cicd-governance-2',
          kind: 'mcq',
          bridge: `Right. Now environments.`,
          interviewer: `Which settings make the production environment a real gate?`,
          options: [
            { text: `Only the environment: production line in the workflow YAML`, why: `Wrong: the YAML only names the environment. GitHub also auto-creates an unprotected environment on first reference.` },
            { text: `Required reviewers (up to six, with prevent self-review available), a deployment branch rule limiting it to main, and optionally a wait timer`, why: `Correct: these are the protection rules in GitHub's environment docs. Any one reviewer approving lets the job proceed.` },
            { text: `Adding CODEOWNERS entries`, why: `Wrong: CODEOWNERS governs reviews of changes, not deployment approvals.` },
            { text: `Setting the repository to private`, why: `Wrong: visibility does not create protection rules; on the Free plan it can even disable environment configuration for private repositories.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-governance-3',
          kind: 'oneword',
          bridge: `Good. An interaction people miss.`,
          interviewer: `Declaring an environment changes the OIDC sub claim from the ref form to a form that starts with which word after the repo name, besides ref? One word.`,
          accepted: [`environment`],
          explanation: `A job that declares an environment presents sub = repo:ORG/REPO:environment:NAME instead of the ref form. That is why adding environment: production to the deploy jobs silently invalidated a trust policy written for ref:refs/heads/main.`,
        },
        {
          id: 'cicd-governance-4',
          kind: 'open',
          bridge: `Last: why not just trust branch protection and drop the verify job?`,
          interviewer: `You re-run lint and tests in the deploy workflow even though PR checks exist. Defend that or drop it.`,
          modelAnswer: "I defend it for now. With no enforced protection, a direct push or a merge with red checks goes straight to the deploy workflow, so the `verify` job is the compensating control. It makes 'tests passed' a property of the deploy, not of a setting someone might not have enabled. The cost is running tests twice and about the same CI minutes again.\n\nOnce a ruleset enforces required checks and the environment has reviewers, I would revisit. Even then I would keep a cheap verification in the deploy path, but I would extract the shared checks into a reusable workflow with `workflow_call` and call them from both places, which also fixes the fact that `npm audit`, the drizzle drift check and Trivy do not currently re-run on push.\n\nThe principle is defence in depth: the deployment pipeline should not assume that everything upstream of it was configured correctly, especially in a repository where the settings are not in version control.",
          keyPoints: [
            `Verify job compensates for unenforced protection`,
            `Cost: duplicate minutes; benefit: property of the deploy`,
            `Extract a reusable workflow so PR and push run the same checks`,
            `Settings are not in git, so do not assume them`,
          ],
        },
      ],
      takeaway: `Intent written in YAML or CODEOWNERS is only enforced by repository settings, so check the settings and keep a compensating control until they exist.`,
    },

    // ───────────── 21. Secrets ─────────────
    {
      id: 'cicd-secrets',
      title: 'Secrets from repo to container',
      level: 'core',
      setup: `Runtime secrets are SSM SecureString parameters injected through the ECS task definition secrets block. CI has no AWS keys, only an account ID secret. VITE_ variables are public. A startup guard refuses to boot on CHANGE_ME placeholders.`,
      steps: [
        {
          id: 'cicd-secrets-1',
          kind: 'open',
          interviewer: `How do secrets get from nowhere-in-git to the running container?`,
          modelAnswer: "Locally, secrets live in gitignored `.env` files, and `.dockerignore` excludes `.env*` so a `COPY . .` cannot put them in a layer. In AWS, the database URL, Redis URL, JWT secrets, Google client secret, email API key and metrics token are SSM Parameter Store SecureStrings under `/astrix/dev/`.\n\nThe ECS task definition's `secrets` block references each parameter ARN with `valueFrom`. The task execution role reads and decrypts them when the container starts and injects them as environment variables, so neither the CI role nor application code needs to fetch them. The ECS docs are explicit that values are injected at start and a changed parameter does not reach running tasks; you launch a new task or force a new deployment.\n\nTerraform creates the parameters with `ignore_changes = [value]`, and for two of them it uses a `CHANGE_ME` placeholder so real values never enter state. The backend's startup guard refuses to boot in production while any required value is a placeholder or localhost. For CI there are no AWS keys at all. The weak parts: `terraform.tfvars` still passes some secrets through state, and nothing rotates the JWT secrets.",
          keyPoints: [
            `.dockerignore excludes .env*; SSM SecureStrings for runtime secrets`,
            `valueFrom plus execution role; injected at task start only`,
            `Placeholders keep real values out of Terraform state; startup guard refuses to boot`,
            `Weak: some secrets through tfvars and state; no rotation`,
          ],
        },
        {
          id: 'cicd-secrets-2',
          kind: 'mcq',
          bridge: `Right. A subtle one about the CI role.`,
          interviewer: `The CI role has ssm:GetParameter on /astrix/dev/*, which also matches SecureString parameters. Why does that not expose the secrets?`,
          options: [
            { text: `SecureStrings cannot be read through the API`, why: `Wrong: they can, with the right permissions.` },
            { text: `Reading the decrypted value also needs kms:Decrypt on the parameter's key, which the role is not granted, so in practice it reads only the plaintext frontend URL; that is a fortunate side effect, not a designed control`, why: `Correct, and worth saying plainly. I would rather narrow the Resource to the one parameter the workflow needs than depend on a missing KMS grant.` },
            { text: `GitHub masks the values in logs`, why: `Wrong: masking applies to logs of registered secrets and is unrelated to what the role can read.` },
            { text: `The parameters are encrypted with the job's OIDC token`, why: `Wrong: OIDC authenticates the role; it is not a parameter encryption key.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-secrets-3',
          kind: 'oneword',
          bridge: `Good. The browser side.`,
          interviewer: `Any environment variable with this prefix is inlined into the Vite bundle and shipped to every browser, so it must never hold a secret. What is the prefix? One word, no underscore needed.`,
          accepted: [`VITE`, `VITE_`, `vite`],
          explanation: `VITE_. Vite exposes only variables with that prefix to client code and inlines them at build time, so treat anything named VITE_* as public.`,
        },
        {
          id: 'cicd-secrets-4',
          kind: 'open',
          bridge: `What if one leaks?`,
          interviewer: `Gitleaks flags a real key in a PR, or worse, it slips through into main. What do you do?`,
          modelAnswer: "I treat the secret as burned. Rotate it first, then clean up. Rewriting history on a public repository does not un-leak it, because forks, clones and caches may already hold it, so I do not rely on that.\n\nThen I ask how it got past the other controls. Gitleaks runs with full history on PRs, but it only runs after a push; there are no pre-commit hooks, so a local hook is the better first line. And there is no `.gitleaks.toml` or ignore file, so false positives would have no documented exception path; I would add a targeted allowlist with a comment, never disable the job.\n\nFor a leaked AWS credential specifically, I would check CloudTrail for use. Here that risk is lower because CI has no keys, but a leaked database URL or JWT secret would need rotation plus a forced redeploy, since running tasks only see values at start.",
          keyPoints: [
            `Rotate first; history rewrites do not un-leak`,
            `Pre-commit hook as an earlier line; gitleaks as the enforceable backstop`,
            `Targeted allowlist with a comment for false positives`,
            `Force a new deployment so tasks pick up rotated values`,
          ],
        },
      ],
      takeaway: `Keep secrets out of images and state, inject them at start with a narrow execution role, and remember rotation needs a redeploy.`,
    },

    // ───────────── 22. DORA ─────────────
    {
      id: 'cicd-dora',
      title: 'What the pipeline says about DORA metrics',
      level: 'deep',
      setup: `The interviewer asks for the four DORA metrics for this project. The honest answer separates what the pipeline is designed to deliver from what can be measured when no deploy has completed.`,
      steps: [
        {
          id: 'cicd-dora-1',
          kind: 'open',
          interviewer: `Give me the DORA metrics for AstriX. Be careful with what you can support.`,
          modelAnswer: "I can describe the design and what I can actually measure. Deployment frequency is high by design: every merge touching backend or client code starts a deploy. Measured, the recorded runs failed at AWS authentication, so effective automated deploy frequency was about zero when I checked.\n\nLead time would be bounded by tests, the five-minute scan window, the migration task and up to about ten minutes for service stability, so tens of minutes if it worked. That is a design estimate, not a measurement. Change failure rate and time to restore are not tracked at all: there is no event store, no tagging of incidents with SHAs, and the rollback workflow has the re-pointing bug, so true time to restore would be a manual `update-service --task-definition`.\n\nTo measure properly, I would use GitHub's Deployments API, which `environment:` already populates, record SHA and timestamps per deploy, mark a deployment failed when a rollback or the circuit breaker fires, and compute the four numbers weekly. I would not quote a number I do not have.",
          keyPoints: [
            `Separates designed from measured; measured frequency about zero`,
            `Lead time is a design estimate (tests, scan window, migrations, stability wait)`,
            `Change failure rate and time to restore untracked; rollback bug`,
            `Use the Deployments API as the event source`,
          ],
        },
        {
          id: 'cicd-dora-2',
          kind: 'mcq',
          bridge: `Good. Compute one.`,
          interviewer: `Suppose over a month there were 20 production deployments, 3 of which caused an incident or rollback. What is the change failure rate?`,
          options: [
            { text: `3 percent`, why: `Wrong: that divides by 100 instead of 20.` },
            { text: `15 percent, because 3 of 20 is 0.15`, why: `Correct: change failure rate is failed deployments divided by total deployments, 3 divided by 20 equals 0.15.` },
            { text: `85 percent`, why: `Wrong: that is the success rate, 17 of 20.` },
            { text: `Cannot be computed without lead time`, why: `Wrong: the metric needs only failures and total deployments.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-dora-3',
          kind: 'open',
          bridge: `Which would you improve first, and why not frequency?`,
          interviewer: `Pick one metric to improve first and justify it for this project.`,
          modelAnswer: "Time to restore, by fixing rollback and rehearsing it. It is cheap, it has the highest incident impact, and it is where the evidence is worst: the rollback workflow registers a revision but never points the service at it. I would fix that, add a post-deploy version check, and test the path on a schedule by deploying a known-good older SHA and confirming through a version endpoint that the running image changed.\n\nThen change failure rate, with a smoke test and alarms, because it tells me if deploys are safe. I would not optimise deployment frequency: it is already limited only by merge rate. The constraint is confidence, not mechanics.\n\nI would also say that these four numbers are a conversation tool for a team and are easy to game. For a solo project they are mostly a prompt to ask whether each deploy is verified and reversible, not a score to chase.",
          keyPoints: [
            `Time to restore first: fix and rehearse rollback`,
            `Then change failure rate via smoke tests and alarms`,
            `Frequency is bounded by confidence, not tooling`,
            `Metrics are a prompt, not a score`,
          ],
        },
      ],
      takeaway: `Quote DORA numbers only if an event store produced them; otherwise describe the design and name the gaps.`,
    },

    // ───────────── 23. Weakest part ─────────────
    {
      id: 'cicd-weakest',
      title: 'Curveball: what is the weakest part of this pipeline?',
      level: 'deep',
      setup: `The interviewer has read the repo. They ask the question designed to see whether you know your own system's defects, and whether you can prioritise.`,
      steps: [
        {
          id: 'cicd-weakest-1',
          kind: 'open',
          interviewer: `What is the weakest part of this pipeline? Rank what you find.`,
          modelAnswer: "The weakest part is that it has never demonstrably worked end to end, and several defects hide each other. The recorded deploy runs all failed at OIDC. Behind that, I can show from the code that fixing it exposes the next layer: the trust policy does not match jobs that declare an environment; the role lacks `ecr:DescribeImageScanFindings`, so the scan gate fails with a misleading message; `latest` moves before migrations; the circuit breaker does not give me a different image to roll back to unless revisions are pinned; and the rollback workflow registers a revision but never deploys it.\n\nMeanwhile the controls that should catch these, branch protection, required reviewers and a post-deploy smoke test, are not configured, and the PR gate itself is red because the Trivy action reference no longer resolves.\n\nSo the root cause is not one bug. The pipeline was written and reasoned about carefully, but not exercised, and nothing forced that. The remedy is process as much as code: get one deploy green in a sandbox, add post-deploy verification, rehearse a rollback, and turn on the settings that make the YAML's intent enforceable.",
          keyPoints: [
            `Never demonstrated end to end; defects mask each other`,
            `OIDC subject, scan permission, latest ordering, rollback re-pointing, broken Trivy ref`,
            `Missing enforced controls and post-deploy verification`,
            `Root cause: unexercised design; fix by exercising it`,
          ],
        },
        {
          id: 'cicd-weakest-2',
          kind: 'open',
          bridge: `Fine. Which first, and how do you verify without risking production?`,
          interviewer: `Pick the first fix and tell me how you would verify each one safely.`,
          modelAnswer: "The OIDC subject and the account-side provider and role, because nothing else can be tested before authentication works. Then the scan permission, then pinned-revision deploys with the migration moved before the service update, then rollback.\n\nTo verify without risking production: run the same Terraform modules in a sandbox account, or `workflow_dispatch` against dev with an approval, and watch the CloudTrail `AssumeRoleWithWebIdentity` events and the ECS service events. Each fix gets its own PR so a regression is attributable, and I run the rollback path on purpose, deploying a known-good older SHA and checking a version endpoint.\n\nI would also be careful with my commands. Read-only investigation, such as `describe-services`, `describe-task-definition` and `describe-images`, is fine anywhere. Anything that changes live infrastructure goes through the pipeline or an explicit, reviewed operator command, not an ad-hoc call.",
          keyPoints: [
            `OIDC first because it blocks all other testing`,
            `Then scan permission, pinned revisions with migrations first, then rollback`,
            `Sandbox account or dispatch against dev; watch CloudTrail and ECS events`,
            `Read-only commands anywhere; changes only via reviewed paths`,
          ],
        },
        {
          id: 'cicd-weakest-3',
          kind: 'mcq',
          bridge: `And what do you tell a stakeholder today?`,
          interviewer: `A stakeholder asks whether deploys are automated. Which answer is honest?`,
          options: [
            { text: `Yes, every merge deploys to production automatically`, why: `Wrong: that is the design. When checked, the automated deploys had not completed successfully.` },
            { text: `The pipeline is designed for it, but when I last checked CI could not authenticate to AWS; manual scripts in infra/scripts are the demonstrated path until a run succeeds end to end`, why: `Correct: it states the design, the evidence and the fallback, and promises nothing the history does not show.` },
            { text: `No, deploys are entirely manual`, why: `Wrong: workflows exist; the accurate statement is that they have not been shown to work.` },
            { text: `It depends on the weather`, why: `Wrong: not an answer.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'cicd-weakest-4',
          kind: 'open',
          bridge: `Last one. Is the code bad?`,
          interviewer: `Is this a badly built pipeline?`,
          modelAnswer: "No, and I would say what is good as well as what is broken. The structure and ordering show real judgement: OIDC instead of keys with a scoped policy, scan before promoting a mutable tag, a fail-closed gate, migrations as a separate task with an exit-code check, content-hash-aware S3 ordering, no plan artifact because it embeds secrets, a `verify` job that does not trust branch protection, a startup guard against placeholder config, a non-root multi-stage image, a schema-versus-migration drift check, and comments that explain why.\n\nThe defects are mostly integration-level: they only appear when the pieces execute together under real credentials and real settings. That is a normal result of writing a pipeline that never ran, and it is fixable in small steps.\n\nWhat I would take from it: a deployment design is a hypothesis until a run proves it, and the job is to shorten the distance between writing a control and watching it fire.",
          keyPoints: [
            `Names the strengths specifically`,
            `Defects are integration-level, not design-level`,
            `A design is a hypothesis until a run proves it`,
            `Small, attributable fixes`,
          ],
        },
      ],
      takeaway: `Naming your own defects first, ranked and with a safe verification plan, is what separates a pipeline you built from one you can operate.`,
    },
  ],
}
