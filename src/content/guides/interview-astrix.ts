import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "interview-astrix",
  "intro": "AstriX is a full-stack workspace, project and task manager in the style of Jira: a React single-page app, an Express and TypeScript API with 40 REST endpoints, Postgres through Drizzle, Redis for sessions and rate limits, and an AWS deployment defined in Terraform and shipped by GitHub Actions. This page is the whole architecture in one reading: a spoken overview you can say aloud, a system map, the technology and file inventories, the six flows an interviewer is most likely to probe with the real code, the trade-offs, the failure modes and tests, and an honest list of gaps. Everything comes from the repository and its git history. Where the resume and the repo disagree, most importantly MongoDB versus Postgres, the guide says exactly what to say.",
  "readingMinutes": 75,
  "sections": [
    {
      "id": "spoken-overview",
      "title": "1. The 60-second and 3-minute overview",
      "blocks": [
        {
          "type": "p",
          "text": "Say these in your own words. They are written to be spoken: short sentences, no jargon before it is defined. Every claim in them is backed by a file in the repo (map in section 4); what is actually deployed is the open question in section 10. The 60-second script is for a screen or an opening line. The 3-minute script is a separate, longer telling for a walkthrough; do not chain them."
        },
        {
          "type": "p",
          "text": "60 seconds. \"AstriX is a workspace, project and task manager in the style of Jira. A user signs up, gets a workspace automatically, creates projects and tasks, and invites teammates with a link. What each person can do depends on their role in that workspace: owner, admin or member. The backend is an Express and TypeScript API. Postgres through Drizzle holds the data, and Redis holds sessions, one-time tokens and rate-limit counters. Login returns a 15-minute access token and a 7-day refresh token in an httpOnly cookie, and both are tied to a server-side session, so logging out really revokes. The frontend is a React single-page app. It runs on AWS: the app in S3 behind CloudFront, the API in a container on ECS Fargate behind a load balancer, all defined in Terraform and deployed by GitHub Actions. The data layer started on MongoDB and moved to Postgres and Redis.\""
        },
        {
          "type": "p",
          "text": "3 minutes, in five beats. Beat 1, the product: \"The domain is user, workspace, project, task. A user can belong to many workspaces through a membership row that carries a role. Tasks have a status, a priority, an assignee and a due date. There is a dashboard with counts, a filterable paginated task table, member management, invite links you can regenerate, password reset, email verification, Google sign-in and a device list with log out everywhere.\""
        },
        {
          "type": "p",
          "text": "Beat 2, the shape of the backend: \"One Express process in layers: routes, controllers, services, then the database. Controllers validate input with Zod and check permissions; services hold the queries. A single deployable on purpose: one team, one database, and workspace creation touches several tables in one transaction. Postgres holds durable relational data. Redis holds what expires or is hot: sessions, single-use tokens and the rate-limit counters, shared across containers.\""
        },
        {
          "type": "p",
          "text": "Beat 3, auth, the part I would dwell on: \"The access token is a 15-minute JWT. Every protected request verifies it, then checks the user in Postgres and the session in Redis, so revoking a session kills a stolen access token immediately. The refresh token is single-use. Each refresh swaps it for a new one, and a Redis script does the compare-and-swap atomically. If an old refresh token shows up again, I treat it as theft and kill the whole session. Google sign-in uses the authorization-code flow with a random state value in a cookie to block cross-site request forgery.\""
        },
        {
          "type": "p",
          "text": "Beat 4, delivery: \"Terraform modules define the network, load balancer, ECS service, registry, secrets in Parameter Store, and S3 with CloudFront. GitHub Actions authenticates to AWS through OIDC, so no AWS keys are stored. A backend deploy runs gated tests, pushes an image tagged with the commit, waits for the registry scan, moves latest only after it passes, runs migrations as a one-off task, then rolls the service.\""
        },
        {
          "type": "p",
          "text": "Beat 5, honesty: \"What is not done: there is one environment, named dev. Postgres and Redis are not provisioned by my Terraform; the connection strings are injected as secrets. The load balancer certificate is self-signed because I have no domain. Parts of the Postgres migration and a later hardening pass were done with Claude Code as a pair, and the commits carry the co-author trailer.\""
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Example: the 10-second version for a recruiter screen",
          "text": "\"A full-stack task manager: React, Express, Postgres and Redis, with a rotating-refresh-token auth design, deployed on AWS with Terraform and GitHub Actions. It started on MongoDB and I moved it to Postgres.\" Four facts, one honest sentence about the migration, and nothing that a follow-up question can break."
        }
      ]
    },
    {
      "id": "system-map",
      "title": "2. System map",
      "blocks": [
        {
          "type": "p",
          "text": "AstriX is a modular monolith: one backend process, one relational database, one Redis, one static frontend. The table lists every moving part. Items marked external are named in configuration but not created by this repo."
        },
        {
          "type": "table",
          "head": [
            "Component",
            "What it does",
            "Where defined"
          ],
          "rows": [
            [
              "React SPA",
              "All UI. Keeps the access token in memory, refreshes it silently, hides controls the role cannot use",
              "client/src"
            ],
            [
              "CloudFront + S3",
              "Serves the built SPA. S3 bucket is private, reached through origin access control. Unknown paths return index.html so client routing works",
              "infra/modules/cloudfront_s3"
            ],
            [
              "ALB",
              "Public HTTP/HTTPS entry for the API. Health check on /health. HTTP on port 80 redirects to HTTPS",
              "infra/modules/alb, infra/environments/dev/main.tf"
            ],
            [
              "ECS Fargate service",
              "Runs the backend container in private subnets. Autoscaling on CPU and memory targets (defaults 1 to 4 tasks). Deployment circuit breaker with rollback",
              "infra/modules/ecs"
            ],
            [
              "Express API",
              "Routes, validation, auth, RBAC checks, services, metrics, logs",
              "backend/src"
            ],
            [
              "Postgres 16",
              "Users, workspaces, members, roles, projects, tasks, OAuth accounts. External: the URL arrives as DATABASE_URL",
              "backend/src/db, docker-compose.yml for local"
            ],
            [
              "Redis 7",
              "Sessions, user-to-sessions index, reset and verification tokens, rate-limit counters. External: REDIS_URL",
              "backend/src/redis, backend/src/services/redis"
            ],
            [
              "Resend",
              "Sends password-reset and verification emails. Optional outside production",
              "backend/src/providers/email.provider.ts"
            ],
            [
              "Google OAuth",
              "Identity provider for Google sign-in (authorization-code flow)",
              "backend/src/providers/google.provider.ts"
            ],
            [
              "SSM Parameter Store + KMS",
              "Holds secrets and URLs. ECS injects them as environment variables when a task starts",
              "infra/modules/parameter-store"
            ],
            [
              "ECR",
              "Stores backend images. Scan on push. Tags: commit SHA and latest",
              "infra/modules/ecr"
            ],
            [
              "CloudWatch + SNS",
              "Container logs, ALB and ECS alarms, an alerts topic with an optional email subscription, an optional monthly budget",
              "infra/modules/alb, ecs; infra/environments/dev/main.tf"
            ],
            [
              "GitHub Actions + OIDC role",
              "PR checks, backend deploy, frontend deploy, infra plan or apply, rollback",
              ".github/workflows, infra/modules/iam"
            ],
            [
              "Terraform state",
              "State in S3 with a DynamoDB lock table named terraform-locks",
              "infra/environments/dev/backend.tf"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Browser (React SPA)\n   |  page + assets                                  |  fetch  <alb-host>/api/*   (Bearer access token,\n   v                                                 |         refresh cookie, CORS with credentials)\n CloudFront --(OAC)--> S3 (private)                  v\n                                              ALB  :443 (self-signed ACM cert)  :80 -> redirect to 443\n                                                |   health check GET /health\n                                                v   only the ALB security group may reach the app port\n                                     ECS Fargate tasks, private subnets, 2 AZ\n                                     Express API  (node:20-alpine, runs as user node)\n                                       |          |            |               |\n                                       v          v            v               v\n                                   Postgres     Redis       Resend         Google OAuth\n                                   (external)  (external)   (HTTPS)        (HTTPS)  <- outbound via NAT gateway\n\n Secrets : SSM Parameter Store (KMS) -> env vars at task start\n Logs    : pino JSON on stdout -> CloudWatch Logs (7-day retention default)\n Metrics : GET /metrics (Prometheus text, optional bearer token). No scraper exists in infra/\n Deploy  : GitHub Actions -> OIDC -> IAM role -> ECR push, one-off migrate task, ECS update, S3 sync, CloudFront invalidate",
          "caption": "Request and data flow. Drawn from app.ts, infra/environments/dev/main.tf and the module files; the API is called on the ALB directly, not through CloudFront."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "The API is not behind CloudFront",
          "text": "The browser loads the SPA from the CloudFront domain and calls the API on the ALB's own DNS name. That makes every API call cross-origin, which is why CORS allows credentials and why the refresh cookie's SameSite and Domain settings matter (section 6.4 and section 10). The infra README says this is deliberate, to avoid caching cookie-authenticated responses at the edge. The comment above trust proxy in app.ts still says CloudFront to ALB to Express; the Terraform is the truth."
        }
      ]
    },
    {
      "id": "technology-inventory",
      "title": "3. Technology inventory",
      "blocks": [
        {
          "type": "p",
          "text": "Versions are the ranges in the package.json files, so the lockfile holds the exact resolved version. Why-chosen text is my reading unless marked repo, meaning the repo's own comments or docs state it. The repo rarely records alternatives, so that column is the usual alternative, not a documented comparison."
        },
        {
          "type": "table",
          "head": [
            "Technology",
            "Version in repo",
            "Role",
            "Why chosen",
            "Alternative"
          ],
          "rows": [
            [
              "Node.js",
              "node:20-alpine image",
              "Runtime",
              "One language across client and server (inferred). Small Alpine image",
              "Go, Deno"
            ],
            [
              "Express",
              "^4.22.3",
              "HTTP framework",
              "Minimal, explicit middleware order (inferred)",
              "Fastify, NestJS"
            ],
            [
              "TypeScript",
              "^5.7.2 backend, ~5.6.2 client",
              "Language, strict mode",
              "Contract drift shows up at compile time. repo: client contract tests exist because a type drifted after the DB port",
              "Plain JS"
            ],
            [
              "PostgreSQL",
              "postgres:16 (compose and tests)",
              "System of record",
              "repo: relational domain, foreign keys, composite indexes, FILTER aggregates",
              "MongoDB (the original), MySQL"
            ],
            [
              "Drizzle ORM + drizzle-kit",
              "^0.45.2, ^0.31.10",
              "Typed query builder, SQL migrations",
              "repo: SQL-shaped API and readable generated migrations, chosen for learning SQL; the migration doc says Prisma is the safer career default",
              "Prisma, Kysely, TypeORM"
            ],
            [
              "pg",
              "^8.23.0",
              "Postgres driver and pool (max 15, min 2 per task by default)",
              "Plain driver under Drizzle. repo: pool bounded so several tasks cannot exhaust the DB connection limit",
              "postgres.js"
            ],
            [
              "Redis + ioredis",
              "redis:7, ioredis ^6.0.0",
              "Sessions, tokens, rate-limit store",
              "repo: TTL-native, atomic Lua and GETDEL, counters shared across tasks",
              "Postgres tables with a sweeper, Memcached"
            ],
            [
              "Zod",
              "^4.6.7 (both sides)",
              "Input validation, response contract tests",
              "One schema gives runtime checks and types (inferred)",
              "Joi, class-validator"
            ],
            [
              "jsonwebtoken",
              "^9.0.3",
              "HS256 access and refresh tokens, audience user",
              "One service signs and verifies, so a shared secret is enough (inferred)",
              "RS256 or EdDSA, PASETO"
            ],
            [
              "bcryptjs",
              "^3.0.3",
              "Password hashing, cost 10",
              "Pure JS, no native build on Alpine (inferred)",
              "argon2, scrypt"
            ],
            [
              "helmet, cors, cookie-parser",
              "^8.1.0, ^2.8.5, ^1.4.7",
              "Security headers, CORS with credentials, cookie parsing",
              "Standard hardening",
              "Hand-rolled headers"
            ],
            [
              "express-rate-limit + rate-limit-redis",
              "^8.7.4, ^6.0.2",
              "Per-route limits, counters in Redis",
              "repo: shared across tasks and restarts",
              "In-memory store"
            ],
            [
              "pino + pino-http",
              "^10.3.1, ^11.0.0",
              "JSON logs with request id, redacted headers",
              "repo: JSON to CloudWatch, same shape locally",
              "Winston"
            ],
            [
              "prom-client",
              "^15.1.3",
              "/metrics: request histogram, in-flight gauge, pg pool gauges",
              "Prometheus text format (inferred)",
              "OpenTelemetry"
            ],
            [
              "Resend",
              "^6.27.0",
              "Transactional email",
              "Simple API (inferred)",
              "SES, SendGrid"
            ],
            [
              "swagger-jsdoc + swagger-ui-express",
              "^6.2.8, ^5.0.1",
              "API docs at /api/docs, not mounted in production",
              "repo: it would expose the full route map",
              "Hand-written OpenAPI"
            ],
            [
              "Vitest + Supertest + Testcontainers",
              "^4.1.11, ^7.2.2, ^11.14.0",
              "Unit, integration, e2e against real Postgres 16 and Redis 7",
              "repo: real containers instead of mocks after the migration",
              "Jest, in-memory fakes"
            ]
          ],
          "caption": "Backend technologies."
        },
        {
          "type": "table",
          "head": [
            "Technology",
            "Version in repo",
            "Role",
            "Why chosen",
            "Alternative"
          ],
          "rows": [
            [
              "React",
              "^18.3.1",
              "UI",
              "Ecosystem and familiarity (inferred)",
              "Vue, Svelte"
            ],
            [
              "Vite",
              "^6.0.5",
              "Dev server and build",
              "Fast builds, import.meta.env for VITE_API_BASE_URL",
              "Next.js (SSR not needed for an authenticated app, inferred)"
            ],
            [
              "React Router",
              "react-router-dom ^7.18.5",
              "Routing, every page lazy-loaded",
              "Declarative routes with layouts and guards",
              "TanStack Router"
            ],
            [
              "TanStack Query",
              "^5.62.11",
              "Server state: cache, retries, invalidation",
              "Keeps fetched data out of global stores",
              "SWR, RTK Query"
            ],
            [
              "Zustand + immer",
              "^4.5.7, ^10.1.1",
              "In-memory access token and user, no persistence",
              "Tiny store; the token must not touch localStorage",
              "Redux Toolkit, Context only"
            ],
            [
              "React Context",
              "built in",
              "AuthProvider: user, workspace, hasPermission",
              "Derived data shared under the app layout",
              "More stores"
            ],
            [
              "react-hook-form + Zod",
              "^7.92.0, ^4.6.7",
              "Forms and validation",
              "Same vocabulary as the server",
              "Formik"
            ],
            [
              "Tailwind + Radix UI",
              "^3.4.17, @radix-ui/* ^1.x to ^2.x",
              "Styling and accessible primitives (shadcn style, 27 files in components/ui)",
              "Owned components, accessible primitives",
              "MUI, Chakra"
            ],
            [
              "TanStack Table + nuqs",
              "^8.20.6, ^2.10.3",
              "Task grid; filters kept in the URL query string",
              "Headless table, shareable filtered views",
              "AG Grid, manual URLSearchParams"
            ],
            [
              "axios",
              "^1.21.1",
              "HTTP client with interceptors for token attach and silent refresh",
              "Interceptors fit the refresh queue",
              "fetch wrapper"
            ],
            [
              "Vitest + Testing Library + jsdom",
              "^4.1.11, ^16.3.3, ^29.1.1",
              "Component, hook and route tests",
              "Same runner as the backend",
              "Jest"
            ]
          ],
          "caption": "Frontend technologies."
        },
        {
          "type": "table",
          "head": [
            "Technology",
            "Version in repo",
            "Role",
            "Why chosen",
            "Alternative"
          ],
          "rows": [
            [
              "Docker",
              "multi-stage backend Dockerfile; compose for local Postgres and Redis",
              "Reproducible image and local services",
              "Same image runs locally and on Fargate",
              "Buildpacks"
            ],
            [
              "Terraform",
              "CI uses 1.7.0, required_version >= 1.0.0, aws provider ~> 5.0",
              "All AWS resources as modules",
              "Reviewable plans, repeatable environments",
              "CDK, Pulumi"
            ],
            [
              "AWS: VPC, ALB, ECS Fargate, ECR",
              "-",
              "Network, load balancing, containers, images",
              "No servers to patch; one service does not need Kubernetes (inferred)",
              "EKS, EC2, App Runner"
            ],
            [
              "AWS: S3, CloudFront (OAC), CloudFront Function",
              "-",
              "Static hosting, SPA routing function, security headers policy",
              "Private bucket, cached globally",
              "Amplify, Vercel"
            ],
            [
              "AWS: SSM Parameter Store + KMS",
              "-",
              "Secrets as SecureString, injected into the task definition",
              "Cheaper than Secrets Manager (inferred)",
              "Secrets Manager"
            ],
            [
              "AWS: ACM (self-signed import), CloudWatch, SNS, Budgets, IAM OIDC",
              "tls provider generates the cert",
              "TLS on ALB, alarms, alerts, cost alert, keyless CI",
              "No domain yet, so a self-signed cert",
              "Real cert on a domain"
            ],
            [
              "AWS: DynamoDB",
              "table terraform-locks",
              "Terraform state lock only",
              "Used by the S3 backend lock setting (inferred)",
              "S3 native locking"
            ],
            [
              "GitHub Actions",
              "checkout v4, setup-node v4, configure-aws-credentials v4",
              "CI, deploy, infra plan, rollback",
              "Lives next to the code",
              "Jenkins, CircleCI"
            ],
            [
              "Gitleaks, Trivy, tfsec, npm audit, ECR scan, Dependabot",
              "gitleaks-action v2, trivy-action 0.24.0, tfsec-action v1.0.3",
              "Secrets, image, Terraform and dependency scanning",
              "Cheap layered checks",
              "Snyk, Checkov"
            ],
            [
              "k6",
              "script in backend/loadtest",
              "Load-test scenarios for workspace, project and task CRUD",
              "Scriptable",
              "Artillery, Locust"
            ]
          ],
          "caption": "Infrastructure, delivery and security tooling."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Modular monolith",
              "meaning": "One deployable process whose code is split into layers and modules, as opposed to many small services that talk over the network."
            },
            {
              "term": "Drizzle",
              "meaning": "A TypeScript library that builds SQL queries with a typed API. It is thinner than a full ORM and produces plain SQL migration files."
            },
            {
              "term": "ECS Fargate",
              "meaning": "AWS service that runs containers without you managing servers. You describe CPU, memory and the image; AWS runs the tasks."
            },
            {
              "term": "ALB",
              "meaning": "Application Load Balancer. Receives HTTP or HTTPS and forwards requests to healthy containers."
            },
            {
              "term": "OIDC (in CI)",
              "meaning": "OpenID Connect. GitHub Actions presents a short-lived signed identity token and AWS exchanges it for temporary credentials, so no access keys are stored."
            },
            {
              "term": "OAC",
              "meaning": "Origin access control. Lets CloudFront read a private S3 bucket while the bucket stays closed to everyone else."
            }
          ]
        }
      ]
    },
    {
      "id": "file-map",
      "title": "4. File map: which file does what",
      "blocks": [
        {
          "type": "p",
          "text": "Paths are from the repo root. Responsibilities were checked by reading each file. The anchor table after the backend map gives path:line for files that the uncommitted edits do not touch; the three files that are edited (auth.service.ts, session.service.ts, token.service.ts) have no line numbers because they would drift."
        },
        {
          "type": "table",
          "head": [
            "Path",
            "Responsibility",
            "Key exports"
          ],
          "rows": [
            [
              "backend/src/index.ts",
              "Process lifecycle: refuses to boot on bad production config, pings Postgres, listens, drains on SIGTERM with a 10-second forced exit",
              "startServer, shutdown"
            ],
            [
              "backend/src/app.ts",
              "Pure Express assembly with no listen call, so tests can build the real app. Middleware order, health, metrics, router mounts",
              "buildApp"
            ],
            [
              "backend/src/config/app.config.ts",
              "Every env var, defaults, JWT and cookie settings, rate-limit ceilings",
              "config"
            ],
            [
              "backend/src/config/production-config.ts",
              "Lists missing, placeholder or localhost values that must fail a production boot",
              "findProductionConfigProblems"
            ],
            [
              "backend/src/routes/*.ts",
              "Maps verbs and paths to controllers. auth.route.ts also defines the six rate limiters and the Google start route",
              "authRoutes, workspaceRoutes, projectRoutes, taskRoutes, userRoutes, memberRoutes"
            ],
            [
              "backend/src/controllers/*.ts",
              "Parse input with Zod, resolve the caller's role, call roleGuard, call a service, shape the response. auth.controller.ts also sets and clears cookies",
              "one handler per endpoint, wrapped in asyncHandler"
            ],
            [
              "backend/src/services/auth.service.ts",
              "Register, login verification, OAuth account linking, refresh, logout, reset, verify email, change password, session revoke, access-token authentication",
              "createSessionService, refreshAccessTokenService, authenticateAccessTokenService"
            ],
            [
              "backend/src/services/{workspace,project,task,member,user,account}.service.ts",
              "Drizzle queries, transactions and business rules (owner cannot be removed, assignee must be a member, delete account blocked while owning a workspace)",
              "createWorkspaceService, getAllTasksService, getMemberRoleInWorkspace"
            ],
            [
              "backend/src/services/redis/session.service.ts",
              "Session hash, per-user session set, atomic rotate script, bulk invalidation",
              "createSession, compareAndRotateSessionToken, invalidateSession"
            ],
            [
              "backend/src/services/redis/token.service.ts",
              "Single-use reset and verification tokens in Redis",
              "storeToken, consumeToken"
            ],
            [
              "backend/src/db/schema.ts",
              "Seven tables, five enums, indexes, relations",
              "users, workspaces, roles, workspaceMembers, projects, tasks, accounts"
            ],
            [
              "backend/src/db/{client,migrate,seed-roles}.ts",
              "Pool and Drizzle instance; the runtime migrator used as a one-off ECS task; idempotent role seeding from the in-code map",
              "db, pool, seedRoles"
            ],
            [
              "backend/src/db/migrations/",
              "Four generated SQL migrations, 0000 to 0003, plus drizzle meta",
              "0003_restore_unique_constraints.sql"
            ],
            [
              "backend/src/middlewares/{auth,asyncHandler,errorHandles}.middleware.ts",
              "Bearer extraction and session check; promise-to-next adapter; one place that maps Zod, AppError, bad JSON and oversize bodies to responses",
              "authenticate, asyncHandler, errorHandler"
            ],
            [
              "backend/src/utils/",
              "jwt, bcrypt, roleGuard, role-permission map, rate-limiter factory, logger with redaction, metrics registry, request-id sanitiser, appError classes, uuid and invite-code generators",
              "signJwtToken, roleGuard, createRateLimiter"
            ],
            [
              "backend/src/providers/",
              "Google authorization URL, code exchange and profile; Resend email sender",
              "exchangeGoogleCodeForProfile, sendPasswordResetEmail"
            ],
            [
              "backend/vitest.config.ts, backend/tests/",
              "Real-container test setup, sequential files, 90/85/90/90 coverage gate. 37 test files: unit 20, integration 10, e2e 7",
              "global-setup.ts, reset-between-tests.ts, contract.e2e.test.ts"
            ]
          ],
          "caption": "Backend."
        },
        {
          "type": "table",
          "head": [
            "Anchor (path:line)",
            "What is there"
          ],
          "rows": [
            [
              "backend/src/app.ts:33",
              "buildApp, start of the middleware chain; /health at :162; router mounts :200 to :207"
            ],
            [
              "backend/src/index.ts:12",
              "startServer: config check, Postgres ping, listen, shutdown"
            ],
            [
              "backend/src/controllers/auth.controller.ts:34",
              "setRefreshTokenCookie; refreshTokenController :142; googleCallbackController :100"
            ],
            [
              "backend/src/controllers/task.controller.ts:25",
              "createTaskController, the template for role-checked handlers"
            ],
            [
              "backend/src/middlewares/auth.middleware.ts:10",
              "authenticate"
            ],
            [
              "backend/src/utils/roleGuard.ts:5",
              "roleGuard; the permission map is in utils/role-permission.ts:3"
            ],
            [
              "backend/src/utils/logger.ts:7",
              "REDACT_PATHS and createLogger"
            ],
            [
              "backend/src/services/member.service.ts:8",
              "getMemberRoleInWorkspace"
            ],
            [
              "backend/src/services/task.service.ts:79",
              "updateTaskService (project and task ownership checks)"
            ],
            [
              "backend/src/db/schema.ts:129",
              "workspaceMembers; tasks at :190"
            ],
            [
              "client/src/lib/axios-client.ts:52",
              "response interceptor with the refresh queue"
            ],
            [
              "client/src/store/store.ts:142",
              "useStoreBase, the non-persisted auth store"
            ],
            [
              ".github/workflows/deploy-backend.yml:90",
              "ECR scan wait; migration task step at :134"
            ],
            [
              ".github/workflows/rollback.yml:103",
              "update-service call; frontend sync with --delete at :175"
            ],
            [
              "infra/modules/iam/main.tf:424",
              "OIDC subject condition"
            ],
            [
              "infra/environments/dev/bootstrap.tf:30",
              "computed_cookie_domain (see section 6.4)"
            ]
          ],
          "caption": "Anchors. Line numbers are from the working tree on the reading date and match HEAD for these files; re-check after any edit."
        },
        {
          "type": "table",
          "head": [
            "Path",
            "Responsibility",
            "Key exports"
          ],
          "rows": [
            [
              "client/src/main.tsx, App.tsx",
              "Mounts QueryProvider, nuqs adapter, toaster, ErrorBoundary and routes",
              "-"
            ],
            [
              "client/src/routes/{index,auth.route,protected.route}.tsx",
              "Three route groups: base, auth-only (redirects signed-in users), protected (redirects anonymous users)",
              "AppRoutes, AuthRoute, ProtectedRoute"
            ],
            [
              "client/src/routes/common/{routes,routePaths}.tsx",
              "Route tables, every page React.lazy",
              "protectedRoutePaths, getWorkspaceHomePath"
            ],
            [
              "client/src/lib/axios-client.ts",
              "Bearer attach, 401 interceptor, single in-flight refresh with a queue",
              "API (default export)"
            ],
            [
              "client/src/lib/api.ts",
              "Thin typed functions, one per endpoint (37 exports)",
              "loginMutationFn, getCurrentUserQueryFn"
            ],
            [
              "client/src/store/store.ts",
              "Zustand auth slice, deliberately not persisted",
              "useStoreBase, useStore"
            ],
            [
              "client/src/context/auth-provider.tsx",
              "Combines current user and current workspace into one context with hasPermission",
              "AuthProvider, useAuthContext"
            ],
            [
              "client/src/hooks/use-permissions.ts, hoc/with-permission.tsx, components/reusable/permission-guard.tsx",
              "Derive permissions from role; hide or redirect for UX only",
              "usePermissions, withPermission, PermissionsGuard"
            ],
            [
              "client/src/page/**, components/**",
              "Pages and feature components; components/ui holds 27 shadcn-style primitives",
              "-"
            ],
            [
              "client/src/test/, **/__tests__/",
              "22 test files with fixtures typed against the API types",
              "fixtures.ts, render.tsx"
            ]
          ],
          "caption": "Frontend."
        },
        {
          "type": "table",
          "head": [
            "Path",
            "Responsibility",
            "Key contents"
          ],
          "rows": [
            [
              "infra/environments/dev/main.tf, variables.tf, backend.tf",
              "The only environment: wires modules, SNS alerts, budget, HTTPS listener; S3 backend with lock table",
              "module blocks, locals for URLs"
            ],
            [
              "infra/modules/networking",
              "VPC 10.0.0.0/16, two public and two private subnets, internet gateway, NAT (single by default), optional flow logs",
              "aws_vpc, aws_nat_gateway"
            ],
            [
              "infra/modules/security",
              "Security groups: ALB open on 80 and 443, tasks open only to the ALB group; optional Lambda, database and endpoint groups",
              "aws_security_group"
            ],
            [
              "infra/modules/alb",
              "Load balancer, target group, HTTP listener or redirect, 5xx and unhealthy-host alarms",
              "aws_lb, aws_lb_target_group"
            ],
            [
              "infra/modules/ecs",
              "Cluster, task definition, service, autoscaling, log group, three alarms",
              "aws_ecs_service"
            ],
            [
              "infra/modules/parameter-store",
              "SecureString parameters and an optional KMS key; DATABASE_URL and REDIS_URL ignore later value changes",
              "aws_ssm_parameter"
            ],
            [
              "infra/modules/iam",
              "ECS execution and task roles, GitHub OIDC provider and deploy role, Lambda roles that nothing uses yet",
              "aws_iam_role"
            ],
            [
              "infra/modules/cloudfront_s3",
              "Private bucket, OAC, distribution, SPA routing function, security headers policy, optional DNS",
              "aws_cloudfront_distribution"
            ],
            [
              ".github/workflows/",
              "pr-check, deploy-backend, deploy-frontend, infra, rollback",
              "see section 6.6"
            ]
          ],
          "caption": "Infrastructure and delivery."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: trace one endpoint through the files out loud",
          "text": "Pick POST /api/task/project/:projectId/workspace/:workspaceId/create. Say: task.route.ts mounts it, app.ts put authenticate in front, task.controller.ts parses with createTaskSchema, getMemberRoleInWorkspace finds the role, roleGuard checks CREATE_TASK, createTaskService checks the project belongs to the workspace and inserts. Doing this once for each of three endpoints makes the layering stick."
        }
      ]
    },
    {
      "id": "data-layer",
      "title": "5. Data layer: Postgres, Drizzle and the Redis keyspace",
      "blocks": [
        {
          "type": "p",
          "text": "Postgres is the system of record. Redis holds anything that should expire on its own or is read on every request. The split is the single most useful thing to explain about this backend, because it is the answer to most \"why two stores\" follow-ups."
        },
        {
          "type": "table",
          "head": [
            "Table",
            "Purpose",
            "Constraints and indexes worth knowing"
          ],
          "rows": [
            [
              "users",
              "Identity. passwordHash is null for Google-only users. currentWorkspaceId points at the workspace the UI opens",
              "unique index on email; FK to workspaces set null on delete; index on currentWorkspaceId"
            ],
            [
              "workspaces",
              "Tenant boundary. ownerId, inviteCode",
              "unique index on inviteCode (16 random bytes, hex)"
            ],
            [
              "roles",
              "Three rows seeded at deploy: OWNER, ADMIN, MEMBER, each with a permission array",
              "unique index on name"
            ],
            [
              "workspace_members",
              "User in workspace with a role",
              "unique (userId, workspaceId); cascade on user and workspace delete; index on workspaceId"
            ],
            [
              "projects",
              "Belongs to a workspace; emoji default",
              "index (workspaceId, createdAt) serves newest-first lists without a sort"
            ],
            [
              "tasks",
              "Belongs to project and workspace; status, priority, assignee, due date, taskCode",
              "seven indexes including unique taskCode and (workspaceId, projectId), (workspaceId, status); cascades from project and workspace; assignee set null"
            ],
            [
              "accounts",
              "One row per login method: EMAIL or GOOGLE (enum also lists GITHUB and FACEBOOK, unused)",
              "unique (provider, providerId), index on userId"
            ]
          ],
          "caption": "Seven tables and five enums (role_name, permission, task_status, task_priority, oauth_provider) in backend/src/db/schema.ts."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const workspaceMembers = pgTable(\n  \"workspace_members\",\n  {\n    id: uuid(\"id\").primaryKey().defaultRandom(),\n    userId: uuid(\"user_id\").notNull().references(() => users.id, { onDelete: \"cascade\" }),\n    workspaceId: uuid(\"workspace_id\").notNull().references(() => workspaces.id, { onDelete: \"cascade\" }),\n    roleId: uuid(\"role_id\").notNull().references(() => roles.id),\n    joinedAt: timestamp(\"joined_at\", { withTimezone: true }).notNull().defaultNow(),\n    // createdAt, updatedAt omitted\n  },\n  (t) => ({\n    userWorkspaceUnique: uniqueIndex(\"workspace_members_user_workspace_unique\").on(t.userId, t.workspaceId),\n    workspaceIdx: index(\"workspace_members_workspace_id_idx\").on(t.workspaceId),\n  })\n);",
          "caption": "backend/src/db/schema.ts, condensed (timestamps and one relation removed). The unique pair is what stops a double join under a race."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "const { userId, workspaceId } = await db.transaction(async (tx) => {\n  const [existingUser] = await tx.select().from(users).where(eq(users.email, email));\n  if (existingUser) throw new BadRequestException(\"Email already exists\");\n\n  const passwordHash = await hashValue(password);\n  const [user] = await tx.insert(users).values({ email, name, passwordHash }).returning();\n  await tx.insert(accounts).values({ userId: user.id, provider: \"EMAIL\", providerId: email });\n\n  const [ownerRole] = await tx.select().from(roles).where(eq(roles.name, Roles.OWNER));\n  const [workspace] = await tx.insert(workspaces).values({\n    name: \"My Workspace\", ownerId: user.id, inviteCode: generateInviteCode(),\n  }).returning();\n\n  await tx.insert(workspaceMembers).values({ userId: user.id, workspaceId: workspace.id, roleId: ownerRole.id });\n  await tx.update(users).set({ currentWorkspaceId: workspace.id }).where(eq(users.id, user.id));\n  return { userId: user.id, workspaceId: workspace.id };\n});\n// verification email is sent after commit, in a try/catch, so a mail failure cannot undo the signup",
          "caption": "backend/src/services/auth.service.ts, registerUserService, condensed (not-found check and description removed). Five writes commit together or not at all."
        },
        {
          "type": "table",
          "head": [
            "Redis key",
            "Type",
            "TTL",
            "Purpose"
          ],
          "rows": [
            [
              "session:{sessionId}",
              "hash: userId, userAgent, ipAddress, isValid, refreshTokenHash, createdAt",
              "7 days, renewed on rotation",
              "The server-side session behind both tokens"
            ],
            [
              "user:{userId}:sessions",
              "set of session ids",
              "7 days, renewed when a session is created (working tree; HEAD has no TTL)",
              "Powers the device list and log out everywhere"
            ],
            [
              "pwreset:{sha256(token)}",
              "string: userId",
              "30 minutes",
              "Single-use reset link, consumed with GETDEL"
            ],
            [
              "emailverify:{sha256(token)}",
              "string: userId",
              "24 hours",
              "Single-use verification link"
            ],
            [
              "pwreset:user:{userId}, emailverify:user:{userId}",
              "string: current token hash",
              "same as the token",
              "Newest link replaces the older one (working tree only)"
            ],
            [
              "ratelimit:{name}:...",
              "counters written by rate-limit-redis",
              "15-minute window",
              "Limiters: api, auth, refresh, password-reset, oauth, email-verification, change-password, delete-account"
            ]
          ],
          "caption": "Redis keyspace, from session.service.ts, token.service.ts, rate-limiter.ts and auth.route.ts. Only SHA-256 hashes of tokens are stored, never the raw token."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "-- Hand-written prelude: rows written while these constraints were missing may\n-- violate them, which would make CREATE UNIQUE INDEX fail mid-deploy.\nUPDATE \"tasks\" SET \"task_code\" = 'task-' || substr(md5(\"id\"::text), 1, 12)\nWHERE \"task_code\" IN (SELECT \"task_code\" FROM \"tasks\" GROUP BY \"task_code\" HAVING count(*) > 1);\n-- ... same repair for duplicate invite codes, duplicate OAuth identities, mixed-case emails ...\nCREATE UNIQUE INDEX \"accounts_provider_provider_id_idx\" ON \"accounts\" USING btree (\"provider\",\"provider_id\");\nCREATE UNIQUE INDEX \"tasks_task_code_idx\" ON \"tasks\" USING btree (\"task_code\");\nCREATE UNIQUE INDEX \"workspaces_invite_code_idx\" ON \"workspaces\" USING btree (\"invite_code\");",
          "caption": "backend/src/db/migrations/0003_restore_unique_constraints.sql, condensed. Commit 57d744a: the first Drizzle schema silently lost unique constraints the Mongo models had. The migration repairs data first, then adds the indexes."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Example: a bug the migration taught you",
          "text": "The first Drizzle port of roles had no unique index on name. It surfaced only because seed-roles.ts uses onConflictDoNothing, which needs a real constraint to target. A schema port is not finished when it compiles; it is finished when every invariant the old store enforced is listed and re-enforced. This is a concrete, true story for the question about what went wrong in the migration."
        }
      ]
    },
    {
      "id": "flow-protected-request",
      "title": "6.1 Flow: a protected request and the RBAC check",
      "blocks": [
        {
          "type": "p",
          "text": "Walk this flow first in an interview, because it shows the layering and where authorization lives. The sequence is the order of app.use calls in buildApp, then one controller."
        },
        {
          "type": "list",
          "items": [
            "helmet sets security headers. pino-http assigns a request id (a client-supplied x-request-id is used only when it matches a safe pattern) and echoes it in the response.",
            "A metrics middleware starts a histogram timer and counts in-flight requests. The route label is the matched pattern, not the raw URL, so label cardinality stays bounded.",
            "express.json with a 1 MB limit, then cookie-parser. There is no urlencoded parser because no route reads form bodies.",
            "CORS: origins from FRONTEND_ORIGIN (a comma list is allowed), credentials true, headers Content-Type and Authorization.",
            "General rate limiter: 300 requests per 15 minutes per IP by default, stored in Redis, skipped for /health.",
            "/health pings Postgres and Redis and returns 503 DEGRADED if either fails. /metrics checks an optional bearer token.",
            "Routers. /auth is mostly public. The other five routers are mounted behind authenticate.",
            "404 handler, then the single errorHandler. Controllers throw; asyncHandler forwards to next."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "app.use(`${BASE_PATH}/auth`, authRoutes);\napp.use(`${BASE_PATH}/user`, authenticate, userRoutes);\napp.use(`${BASE_PATH}/workspace`, authenticate, workspaceRoutes);\napp.use(`${BASE_PATH}/project`, authenticate, projectRoutes);\napp.use(`${BASE_PATH}/task`, authenticate, taskRoutes);\napp.use(`${BASE_PATH}/member`, authenticate, memberRoutes);",
          "caption": "backend/src/app.ts, router mounts. Nine endpoints are public (all in /auth), 31 sit behind authenticate."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const createTaskController = asyncHandler(async (req: Request, res: Response) => {\n  const userId = req.user!.id;\n\n  const body = createTaskSchema.parse(req.body);\n  const projectId = projectIdSchema.parse(req.params.projectId);\n  const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);\n\n  const { role } = await getMemberRoleInWorkspace(userId, workspaceId);\n  roleGuard(role, [Permissions.CREATE_TASK]);\n\n  const { task } = await createTaskService(workspaceId, projectId, userId, {\n    ...body,\n    taskCode: generateTaskCode(),\n  });\n\n  return res.status(HTTPSTATUS.OK).json({ message: \"Task created successfully\", task });\n});",
          "caption": "backend/src/controllers/task.controller.ts. Validate, find the caller's role in this workspace, guard, then call the service. The same shape repeats across the workspace, project and task controllers."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const getMemberRoleInWorkspace = async (userId: string, workspaceId: string) => {\n  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId));\n  if (!workspace) throw new NotFoundException(\"Workspace not found\");\n\n  const [member] = await db\n    .select({ roleName: roles.name })\n    .from(workspaceMembers)\n    .innerJoin(roles, eq(workspaceMembers.roleId, roles.id))\n    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)));\n\n  if (!member) throw new UnauthorizedException(\"You are not a member of this workspace\");\n  return { role: member.roleName };\n};\n\nexport const roleGuard = (role: keyof typeof RolePermissions, requiredPermissions: PermissionType[]) => {\n  const permissions = RolePermissions[role];\n  const hasPermission = requiredPermissions.every((permission) => permissions.includes(permission));\n  if (!hasPermission) throw new ForbiddenException(\"You do not have the necessary permissions to perform this action\");\n};",
          "caption": "backend/src/services/member.service.ts and backend/src/utils/roleGuard.ts, joined and lightly condensed. The caller's role is read from the database on every request, never from the token."
        },
        {
          "type": "table",
          "head": [
            "Permission",
            "OWNER",
            "ADMIN",
            "MEMBER",
            "Enforced by"
          ],
          "rows": [
            [
              "VIEW_ONLY",
              "yes",
              "yes",
              "yes",
              "every read endpoint"
            ],
            [
              "CREATE_TASK, EDIT_TASK",
              "yes",
              "yes",
              "yes",
              "task create and update"
            ],
            [
              "DELETE_TASK",
              "yes",
              "yes",
              "no",
              "task delete"
            ],
            [
              "CREATE_PROJECT, EDIT_PROJECT, DELETE_PROJECT",
              "yes",
              "yes",
              "no",
              "project endpoints"
            ],
            [
              "MANAGE_WORKSPACE_SETTINGS",
              "yes",
              "yes",
              "no",
              "invite code reset"
            ],
            [
              "EDIT_WORKSPACE, DELETE_WORKSPACE",
              "yes",
              "no",
              "no",
              "workspace update and delete (delete also checks ownerId in the service)"
            ],
            [
              "CHANGE_MEMBER_ROLE, REMOVE_MEMBER",
              "yes",
              "no",
              "no",
              "role change, member removal"
            ],
            [
              "ADD_MEMBER",
              "yes",
              "yes",
              "no",
              "defined, not checked by any controller (joining uses an invite code)"
            ],
            [
              "CREATE_WORKSPACE",
              "yes",
              "no",
              "no",
              "defined, not checked: any signed-in user can create a workspace"
            ]
          ],
          "caption": "The 14 permissions and three roles, from backend/src/utils/role-permission.ts. Roles are seeded into the roles table, but the guard reads the in-code map; the roles.permissions column is not consulted."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Say it precisely: RBAC is a function called inside controllers",
          "text": "The resume says RBAC middleware. In the code it is roleGuard, a plain function that each controller calls after looking up the caller's role. It is not Express middleware. Call it \"role-based access control with a static permission map, enforced in the controllers and scoped by workspace\". The wording costs nothing and removes a point an interviewer could correct."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Example: why every service query carries the workspace id",
          "text": "updateTaskService loads the project and rejects it unless project.workspaceId equals the workspace in the URL, then loads the task and rejects it unless task.projectId matches. Without those two checks, a MEMBER of workspace A could pass workspace A in the URL and a task id from workspace B. The role check passes for A; the ownership checks stop the cross-tenant write."
        }
      ]
    },
    {
      "id": "flow-login-session",
      "title": "6.2 Flow: login, session and per-request authentication",
      "blocks": [
        {
          "type": "p",
          "text": "Login creates a Redis session first, then signs two JWTs that both carry the session id, then stores the hash of the refresh token on the session. The session id has to exist before the token can be signed, which is why the hash is written second."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const createSessionService = async ({ userId, userAgent, ipAddress }: CreateSessionParams) => {\n  const sessionId = await createSession({ userId, userAgent, ipAddress, refreshTokenHash: \"\" });\n\n  const accessToken = signJwtToken<TokenPayload>({ userId, sessionId }, accessTokenSignOptions);\n  const refreshToken = signJwtToken<TokenPayload>({ userId, sessionId }, refreshTokenSignOptions);\n\n  await rotateSessionToken(sessionId, hashToken(refreshToken));\n  return { accessToken, refreshToken, sessionId };\n};\n\nconst hashToken = (rawToken: string): string =>\n  crypto.createHash(\"sha256\").update(rawToken).digest(\"hex\");",
          "caption": "backend/src/services/auth.service.ts. Two secrets (JWT_ACCESS_TOKEN_SECRET, JWT_REFRESH_TOKEN_SECRET), HS256, audience user, 15 minutes and 7 days by default."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "res.cookie(config.COOKIE.REFRESH_TOKEN_NAME, refreshToken, {\n  httpOnly: config.COOKIE.HTTP_ONLY,   // true\n  secure: config.COOKIE.SECURE,        // NODE_ENV !== \"development\"\n  sameSite: config.COOKIE.SAME_SITE,   // \"lax\"\n  path: config.COOKIE.PATH,            // \"/\"\n  domain: config.COOKIE.DOMAIN,        // COOKIE_DOMAIN or host-only\n  maxAge: 7 * 24 * 60 * 60 * 1000,\n});\n// login responds with: { message, access_token, user }  (the refresh token is only in the cookie)",
          "caption": "backend/src/controllers/auth.controller.ts, setRefreshTokenCookie, with the values from app.config.ts as comments."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const authenticateAccessTokenService = async (accessToken: string) => {\n  const result = verifyJwtToken<TokenPayload>(accessToken, accessTokenSignOptions.secret);\n  if (!result.valid) throw new UnauthorizedException(result.error);\n  const { userId, sessionId } = result.payload;\n\n  const [user] = await db.select().from(users).where(eq(users.id, userId));\n  if (!user) throw new UnauthorizedException(\"User not found\");\n  if (!user.isActive) throw new UnauthorizedException(\"User is not active\");\n\n  const session = await getSession(sessionId);\n  if (!session) throw new UnauthorizedException(\"Session not found\");\n  if (session.isValid !== \"1\") throw new UnauthorizedException(\"Session has been revoked\");\n  if (session.userId !== userId) throw new UnauthorizedException(\"Invalid Session\");\n\n  return { userId, sessionId };\n};",
          "caption": "backend/src/services/auth.service.ts, condensed. Signature check, then one Postgres read and one Redis read per request. This is what makes logout and device revocation immediate."
        },
        {
          "type": "p",
          "text": "Three details to keep ready. First, login and the unknown-email path return the same 401 and the same message, and the unknown-email path still runs a bcrypt compare against a dummy hash so the two paths take similar time. Second, forgot-password returns the same response whether or not the account exists. Third, change-password and reset-password invalidate sessions: reset kills all, change keeps the caller's own session and kills the rest."
        }
      ]
    },
    {
      "id": "flow-refresh-rotation",
      "title": "6.3 Flow: refresh rotation and reuse detection",
      "blocks": [
        {
          "type": "p",
          "text": "The refresh endpoint reads the cookie, verifies the refresh JWT, loads the session, mints a new pair, and asks Redis to swap the stored hash only if the presented token is still the current one. A token that was already swapped out is treated as stolen."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "const COMPARE_AND_ROTATE = `\nif redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end\nif redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end\nredis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])\nredis.call('EXPIRE', KEYS[1], ARGV[3])\nreturn 'rotated'\n`;\n\nexport const compareAndRotateSessionToken = async (sessionId, expectedRefreshTokenHash, newRefreshTokenHash) =>\n  (await redis.eval(COMPARE_AND_ROTATE, 1, `session:${sessionId}`,\n    expectedRefreshTokenHash, newRefreshTokenHash, SESSION_TTL_SECONDS)) as RotationOutcome;",
          "caption": "backend/src/services/redis/session.service.ts, signature types shortened. Redis runs a script as one atomic step, so check and write cannot interleave."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "const accessToken = signJwtToken<TokenPayload>({ userId, sessionId }, accessTokenSignOptions);\nconst rotatedRefreshToken = signJwtToken<TokenPayload>({ userId, sessionId }, refreshTokenSignOptions);\n\nconst outcome = await compareAndRotateSessionToken(\n  sessionId, hashToken(refreshToken), hashToken(rotatedRefreshToken)\n);\nif (outcome === \"reused\") {\n  await invalidateSession(sessionId, userId);\n  throw new UnauthorizedException(\"Refresh token reuse detected. Please log in again.\");\n}\nif (outcome === \"invalid\") throw new UnauthorizedException(\"Session expired or invalid\");\nreturn { accessToken, refreshToken: rotatedRefreshToken };",
          "caption": "backend/src/services/auth.service.ts, refreshAccessTokenService, last part. The controller then sets the new cookie, or clears it on any failure."
        },
        {
          "type": "table",
          "head": [
            "Outcome",
            "Meaning",
            "What happens"
          ],
          "rows": [
            [
              "rotated",
              "Presented hash equals the stored one, session valid",
              "New hash stored, TTL renewed, new access token and refresh cookie returned"
            ],
            [
              "reused",
              "Session valid but the stored hash is different",
              "Session deleted from Redis and from the user's set; 401; the real user must log in again"
            ],
            [
              "invalid",
              "Session missing or isValid is not 1",
              "401, cookie cleared"
            ]
          ],
          "caption": "Three outcomes of the Lua script."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Uncommitted code in this flow",
          "text": "The atomic Lua rotation described here is in the working tree, not in HEAD, which still has a read-then-write refresh. See the first row of the gaps table in section 10."
        }
      ]
    },
    {
      "id": "flow-google-oauth",
      "title": "6.4 Flow: Google sign-in with a CSRF state",
      "blocks": [
        {
          "type": "p",
          "text": "The SPA sends the browser to GET /api/auth/google on the API. The API creates a random state, stores it in a short-lived httpOnly cookie, and redirects to Google. Google redirects back to /api/auth/google/callback with a code and the same state. The API compares the state to the cookie before doing anything else."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "authRoutes.get(\"/google\", oauthLimiter, (req, res) => {\n  const state = generateGoogleOAuthState();          // crypto.randomBytes(32).toString(\"hex\")\n  res.cookie(\"google_oauth_state\", state, {\n    httpOnly: true,\n    secure: config.NODE_ENV !== \"development\",\n    sameSite: \"lax\",\n    maxAge: 10 * 60 * 1000,\n  });\n  res.redirect(getGoogleAuthorizationUrl(state));    // scope \"profile email\", response_type code\n});",
          "caption": "backend/src/routes/auth.route.ts and providers/google.provider.ts. The cookie lives 10 minutes."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "const { code, state } = req.query;\nif (!code || !state) throw new BadRequestException(\"Missing code or state from request\");\n\nconst storedState = req.cookies.google_oauth_state;\nif (!storedState || storedState !== state) throw new UnauthorizedException(\"Invalid OAuth state\");\nres.clearCookie(\"google_oauth_state\");\n\nconst profile = await exchangeGoogleCodeForProfile(code as string);\nconst { user } = await loginOrCreateAccountService({ provider: \"GOOGLE\", providerId: profile.providerId,\n  email: profile.email, displayName: profile.name, picture: profile.picture, emailVerified: profile.emailVerified });\n\nconst { refreshToken } = await createSessionService({ userId: user.id, userAgent: req.headers[\"user-agent\"], ipAddress: req.ip });\nsetRefreshTokenCookie(res, refreshToken);\nres.redirect(`${config.FRONTEND_ORIGIN}/workspace/${user.currentWorkspaceId}`);",
          "caption": "backend/src/controllers/auth.controller.ts, googleCallbackController, condensed. No access token is returned: the SPA lands on the workspace page, finds no token in memory, and the 401 interceptor trades the new cookie for one."
        },
        {
          "type": "p",
          "text": "Account linking is the subtle part. If the Google identity is already linked, log that user in. If not, and the email matches an existing user, link only when Google says the email is verified; otherwise refuse with a message. If the existing account never verified its email, the working-tree change strips its password hash and invalidates its sessions, because whoever registered that address first did not prove they own it. If no user matches, create the user, a workspace, and an OWNER membership in one transaction, as in registration."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: explain why state defends against CSRF",
          "text": "Without state, an attacker can send a victim a callback URL containing the attacker's code, and the victim's browser would log in as the attacker. With state, the callback only works if the browser holds the cookie that was set when this same browser started the flow. Say that, then name the limit: it is login CSRF protection, not general CSRF protection."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "The refresh cookie may be rejected when deployed",
          "text": "Two separate problems, both from reading the Terraform and not yet seen in a browser. First, a Domain mismatch: infra/environments/dev/bootstrap.tf:30 sets computed_cookie_domain to the CloudFront domain, and the update_urls script in that file (enabled by enable_url_auto_update, true in the example tfvars) writes it to the COOKIE_DOMAIN parameter. The API sets the refresh cookie with that Domain on a response from the ALB host, and a browser rejects a cookie whose Domain does not cover the host that set it. main.tf passes the ALB name to the same parameter, so which value wins depends on apply order. If the cookie is rejected, login returns an access token but nothing survives a reload or the 15-minute expiry. Second, even with a correct domain, the SPA and API are different sites and the cookie is SameSite=Lax, which browsers do not send on cross-site fetch. This is the likeliest reason sign-in would fail as deployed. A single custom domain (app and api as sibling subdomains) fixes both."
        }
      ]
    },
    {
      "id": "flow-spa-silent-refresh",
      "title": "6.5 Flow: the SPA, token in memory and silent refresh",
      "blocks": [
        {
          "type": "p",
          "text": "State has three homes on the client. Server data lives in TanStack Query (staleTime is zero for the current user and Infinity for project lists). The access token and user live in a Zustand store with no persistence, so a page reload loses the token. Derived permissions live in a React context built from the user and the current workspace."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "let isRefreshing = false;\nlet failedQueue: Array<{ resolve: (token: string) => void; reject: (error: unknown) => void }> = [];\n\nAPI.interceptors.request.use((config) => {\n  const accessToken = useStoreBase.getState().accessToken;\n  if (accessToken) config.headers[\"Authorization\"] = \"Bearer \" + accessToken;\n  return config;\n});\n\n// response interceptor, on a 401 that is not /auth/refresh and not already retried:\nif (isRefreshing) {\n  return new Promise((resolve, reject) => {\n    failedQueue.push({\n      resolve: (token) => { originalRequest.headers.Authorization = `Bearer ${token}`; resolve(API(originalRequest)); },\n      reject: (err) => reject(err),\n    });\n  });\n}\noriginalRequest._retry = true;\nisRefreshing = true;\ntry {\n  const response = await axios.post(`${baseURL}/auth/refresh`, {}, { withCredentials: true });\n  const { access_token } = response.data;\n  useStoreBase.getState().setAccessToken(access_token);\n  processQueue(null, access_token);\n  originalRequest.headers.Authorization = `Bearer ${access_token}`;\n  return API(originalRequest);\n} catch (refreshError) {\n  processQueue(refreshError, null);\n  useStoreBase.getState().clearAuth();\n  window.location.href = \"/sign-in\";   // unless already on /sign-in or /sign-up\n  return Promise.reject(refreshError);\n} finally {\n  isRefreshing = false;\n}",
          "caption": "client/src/lib/axios-client.ts, condensed: the 401 status check, the error-code mapping and the redirect guard are removed. One refresh call serves every request that failed while it was in flight."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "type AuthState = {\n  accessToken: string | null;\n  user: User | null;\n  isAuthChecking: boolean;\n  isInitialized: boolean;\n  // actions: setAccessToken, setUser, setAuth, clearAuth, setAuthChecking, setInitialized\n};\n\nexport const useStoreBase = create<StoreType>()(\n  devtools(immer((...a) => ({ ...createAuthSlice(...a) })), { name: \"auth-store\", enabled: process.env.NODE_ENV === \"development\" })\n  // No persist middleware: the access token must not be readable from localStorage.\n);",
          "caption": "client/src/store/store.ts, condensed. The comment in the file explains the XSS reasoning; the trade-off is a refresh round trip on every full page load."
        },
        {
          "type": "list",
          "items": [
            "Route groups in routes/index.tsx: base routes (landing, invite, legal), auth routes (AuthRoute redirects a signed-in user to their workspace), protected routes (ProtectedRoute redirects an anonymous user to /sign-in, then AppLayout mounts AuthProvider).",
            "AuthProvider loads the current user and the current workspace, then usePermissions looks up the caller's role among workspace.members and maps it through the client copy of RolePermissions.",
            "withPermission and PermissionsGuard hide or redirect for UX. The server is the authority; a hidden button is not a security control.",
            "Task filters (status, priority, keyword, project, assignee) live in the URL through nuqs, so a filtered table is a shareable link. Pagination is server-side.",
            "QueryProvider retries only network errors, up to two times. A 401 is not retried because it means logged out."
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "A known wart you can name before they do",
          "text": "getMemberRoleInWorkspace throws a 401 for a non-member, and the axios interceptor refreshes on every 401, so opening a workspace you do not belong to costs one needless refresh before the redirect to /unauthorized. A 403 would be cleaner. From reading; not run."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Example: contract tests exist because of a real failure",
          "text": "After the Mongo to Postgres port the API returned id and currentWorkspaceId while the client still read _id and currentWorkspace._id. Client tests mocked the old shape, so nothing failed (the comment at the top of contract.e2e.test.ts says exactly this). Commit 80a5545 added Zod schemas that mirror client/src/types/api.type.ts and run against the real API. When a layer boundary breaks silently, pin it with a test on the boundary."
        }
      ]
    },
    {
      "id": "flow-cicd-deploy",
      "title": "6.6 Flow: from pull request to running container",
      "blocks": [
        {
          "type": "p",
          "text": "Five workflows. pr-check runs on every pull request to main. The two deploy workflows run on push to main when files under their directory change, and both can be started by hand. infra plans on pull requests that touch infra and applies only by manual dispatch. rollback is manual."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "# deploy-backend.yml\nverify:    lint, build, test:coverage         # a push to main must not rely on branch protection alone\ndeploy:    needs verify, environment: production\n  - configure-aws-credentials  (OIDC role astrix-dev-github-actions-role)\n  - build image, push ONLY the :<git sha> tag\n  - poll ECR scan until COMPLETE, fail on any CRITICAL finding or if the scan never completes\n  - tag and push :latest          # only now, because the task definition runs :latest\n  - ecs run-task with command [\"node\",\"dist/db/migrate.js\"]; wait; fail unless exit code 0\n  - ecs update-service --force-new-deployment\n  - ecs wait services-stable",
          "caption": "Condensed from .github/workflows/deploy-backend.yml, added in commit d07170d (deploys gated on tests, scan before latest, migrations)."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "aws s3 sync dist/assets s3://$S3_BUCKET/assets --cache-control \"public, max-age=31536000, immutable\"\naws s3 sync dist/ s3://$S3_BUCKET/ --exclude \"assets/*\" --exclude \"*.html\" --cache-control \"public, max-age=3600\"\naws s3 sync dist/ s3://$S3_BUCKET/ --exclude \"*\" --include \"*.html\" --cache-control \"no-cache\"\naws cloudfront create-invalidation --distribution-id <id> --paths \"/*\"",
          "caption": ".github/workflows/deploy-frontend.yml. Hashed assets first and never deleted, so an open tab can still load its old chunks; index.html last with no-cache. The build reads VITE_API_BASE_URL from SSM."
        },
        {
          "type": "table",
          "head": [
            "Workflow",
            "Trigger",
            "Gate"
          ],
          "rows": [
            [
              "pr-check",
              "pull request to main",
              "gitleaks on full history, lint, npm audit at high severity, drizzle-kit drift check (schema.ts changed without a migration fails), build, coverage-gated tests (90/85/90/90), image build and Trivy at CRITICAL and HIGH; client lint, audit, test, build"
            ],
            [
              "deploy-backend",
              "push to main under backend/, or manual",
              "verify job, then environment production (needs required reviewers configured in repo settings to be a real approval), ECR scan, migration task"
            ],
            [
              "deploy-frontend",
              "push to main under client/, or manual",
              "lint and test, then environment production"
            ],
            [
              "infra",
              "PR touching infra/ (validate, tfsec, plan comment); manual dispatch (plan or apply)",
              "apply job uses environment infra-apply; plan file is never uploaded as an artifact because it embeds secret values"
            ],
            [
              "rollback",
              "manual, with target and commit SHA",
              "validates the SHA format, environment production"
            ]
          ],
          "caption": "The five workflows."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Four things in these workflows to verify before you rely on them",
          "text": "One: the AWS role trusts only repo:org/repo:ref:refs/heads/main, while jobs that declare an environment present an environment-scoped OIDC subject, and pull-request plan jobs present a pull_request subject, so the role as written may refuse them. The repo's own todo lists this as found and not fixed. Two: rollback.yml registers a new task definition revision but calls update-service without --task-definition, so the service may keep its current revision. Three: the frontend rollback runs aws s3 sync --delete (rollback.yml:175), which removes hashed assets the older build does not contain, so open tabs can fail to load their chunks; this contradicts the never-delete rule in the forward deploy. Four: Trivy is pinned to 0.24.0. I did not run any workflow."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: tell the deploy story as ordering decisions",
          "text": "Tests before build. Image tagged by commit. Scan before latest, because autoscaling can pull latest at any moment. Migrations before the new tasks serve traffic, which forces expand and contract schema changes. Assets before index.html. Each ordering is a failure you can name."
        }
      ]
    },
    {
      "id": "docker-terraform",
      "title": "7. Docker and Terraform",
      "blocks": [
        {
          "type": "p",
          "text": "The image is built in two stages so the runtime contains compiled JavaScript and production dependencies only. Terraform wires nine modules from one environment directory. This section shows the pieces an interviewer is most likely to ask about: what runs, who can reach it, how secrets arrive, and who may deploy."
        },
        {
          "type": "code",
          "lang": "dockerfile",
          "source": "FROM node:20-alpine AS builder\nWORKDIR /app\nCOPY package.json package-lock.json ./\nCOPY tsconfig.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM node:20-alpine AS production\nWORKDIR /app\nENV NODE_ENV=production\nCOPY package.json package-lock.json ./\nRUN npm  ci --omit=dev\nCOPY --from=builder --chown=node:node /app/dist ./dist\nUSER node\nEXPOSE 8000\nCMD [\"node\", \"dist/index.js\"]",
          "caption": "backend/Dockerfile, verbatim. npm run build runs tsc and copies the SQL migrations into dist/db/migrations, which is why the migration task can run from the same image. The ECS task sets PORT from a Terraform variable, so EXPOSE 8000 is documentation, not the binding."
        },
        {
          "type": "table",
          "head": [
            "Module",
            "What it creates",
            "Settings to know (defaults from variables.tf or the example tfvars)"
          ],
          "rows": [
            [
              "networking",
              "VPC, 2 public and 2 private subnets, internet gateway, NAT, route tables, optional flow logs",
              "10.0.0.0/16; one shared NAT gateway by default (cheaper, one point of failure)"
            ],
            [
              "security",
              "ALB group (80 and 443 from anywhere), tasks group (app port from the ALB group only), optional Lambda, database and endpoint groups",
              "Tasks cannot be reached directly from the internet"
            ],
            [
              "alb",
              "Load balancer, target group, HTTP listener that redirects to HTTPS, two alarms",
              "Health check GET /health every 30s, healthy after 2, unhealthy after 3, 200 to 299; deregistration delay 30s; stickiness off"
            ],
            [
              "acm",
              "Self-signed certificate generated by the tls provider and imported, or a real certificate when a custom domain is enabled",
              "Custom domain disabled by default, so the cert is self-signed"
            ],
            [
              "ecr",
              "Backend repository, scan on push, lifecycle policy",
              "Tags mutable in dev; AES256 encryption"
            ],
            [
              "parameter-store",
              "SecureString parameters for every secret and URL, optional KMS key",
              "DATABASE_URL and REDIS_URL created with a placeholder and ignore later value changes, so real values are set out of band"
            ],
            [
              "iam",
              "ECS execution role (reads parameters), task role, GitHub OIDC provider and deploy role",
              "Deploy role trusts the repo's main branch subject only"
            ],
            [
              "ecs",
              "Cluster, Fargate task definition, service, autoscaling, log group, CPU, memory and no-running-task alarms",
              "512 CPU, 1024 MiB, desired 2, min 1, max 4, targets 70 percent CPU and 80 percent memory, FARGATE weight 1, spot 0, circuit breaker with rollback"
            ],
            [
              "cloudfront_s3",
              "Private encrypted bucket with versioning, OAC, distribution, SPA routing, security headers",
              "Price class 100 in the example file; 403 and 404 return index.html with status 200"
            ]
          ],
          "caption": "Terraform modules. The real terraform.tfvars is gitignored and was not readable here, so deployed values are unverified; these are defaults and example values."
        },
        {
          "type": "code",
          "lang": "hcl",
          "source": "resource \"aws_ecs_task_definition\" \"backend\" {\n  family                   = \"${var.project_name}-${var.environment}-backend\"\n  network_mode             = \"awsvpc\"\n  requires_compatibilities = [\"FARGATE\"]\n  cpu                      = var.task_cpu\n  memory                   = var.task_memory\n  execution_role_arn       = var.ecs_task_execution_role_arn   # pulls the image, reads SSM\n  task_role_arn            = var.ecs_task_role_arn             # the app's own AWS identity\n\n  container_definitions = jsonencode([{\n    name  = \"backend\"\n    image = \"${var.ecr_repository_url}:${var.image_tag}\"\n    secrets = [\n      { name = \"DATABASE_URL\", valueFrom = \"arn:aws:ssm:${var.aws_region}:${var.aws_account_id}:parameter/${var.project_name}/${var.environment}/DATABASE_URL\" },\n      # ... 15 more (16 in total): REDIS_URL, JWT access and refresh secrets and expiries, Google client id,\n      #     secret and callback, FRONTEND_ORIGIN, FRONTEND_GOOGLE_CALLBACK_URL, COOKIE_DOMAIN,\n      #     reset and verification URLs, RESEND_API_KEY, METRICS_AUTH_TOKEN\n    ]\n    healthCheck = { command = [\"CMD-SHELL\", \"wget --no-verbose --tries=1 --spider http://localhost:${var.container_port}${var.health_check_path} || exit 1\"], interval = 30, timeout = 5, retries = 3, startPeriod = 60 }\n  }])\n  lifecycle { ignore_changes = [container_definitions] }\n}\n\nresource \"aws_ecs_service\" \"backend\" {\n  network_configuration { subnets = var.private_subnet_ids, assign_public_ip = false, security_groups = [var.ecs_security_group_id] }\n  deployment_circuit_breaker { enable = true, rollback = true }\n  lifecycle { ignore_changes = [desired_count] }\n}",
          "caption": "infra/modules/ecs/main.tf, condensed (port mappings, log configuration, ulimits and tags removed). ignore_changes on container_definitions means CI, not Terraform, owns what image runs; ignore_changes on desired_count leaves it to autoscaling."
        },
        {
          "type": "code",
          "lang": "hcl",
          "source": "Condition = {\n  StringEquals = { \"token.actions.githubusercontent.com:aud\" = \"sts.amazonaws.com\" }\n  StringLike   = { \"token.actions.githubusercontent.com:sub\" = [\"repo:${var.github_org}/${var.github_repo}:ref:refs/heads/main\"] }\n}",
          "caption": "infra/modules/iam/main.tf, trust policy condition. Keyless CI: GitHub proves who it is, AWS issues temporary credentials. The subject is pinned to one repository and the main branch."
        },
        {
          "type": "code",
          "lang": "hcl",
          "source": "origin {\n  domain_name              = aws_s3_bucket.frontend.bucket_regional_domain_name\n  origin_access_control_id = aws_cloudfront_origin_access_control.frontend.id\n}\nordered_cache_behavior { path_pattern = \"/assets/*\" ... }   # plus *.js and *.css behaviours\ncustom_error_response { error_code = 403  response_code = 200  response_page_path = \"/index.html\" }\ncustom_error_response { error_code = 404  response_code = 200  response_page_path = \"/index.html\" }",
          "caption": "infra/modules/cloudfront_s3/main.tf, condensed. The only origin is S3: an earlier /api/* behaviour pointing at the ALB was removed on purpose, and a comment in the file says why."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: explain execution role versus task role",
          "text": "The execution role belongs to the ECS agent: it pulls the image from ECR, reads the SSM parameters and writes logs. The task role belongs to your code: whatever AWS permissions the app itself needs. The app code calls no AWS API (there is no AWS SDK in package.json), so the task role should need little; read ecs_task_app_permissions in modules/iam before you call it minimal."
        }
      ]
    },
    {
      "id": "trade-offs",
      "title": "8. Trade-offs made",
      "blocks": [
        {
          "type": "p",
          "text": "Each row is a decision the code or the repo's own docs supports. Rows marked inferred are my reading of the code: the repo does not state a reason. Say inferred reasons as \"the reason is\" only if you remember it being your reason; otherwise say \"the effect is\"."
        },
        {
          "type": "table",
          "head": [
            "Decision",
            "Chosen, and why",
            "Alternative",
            "What you give up"
          ],
          "rows": [
            [
              "Process shape",
              "One Express monolith, layers routes, controllers, services Why: repo: the migration plan keeps the same three layers and rules out repository interfaces and DI",
              "Microservices; repository interfaces and DI",
              "Clear seams for swapping stores; controllers are coupled to Drizzle through services"
            ],
            [
              "Primary store",
              "Postgres via Drizzle Why: repo: relational data, foreign keys, transactions, composite indexes, aggregates with FILTER; also a stated goal of learning Postgres and Redis",
              "MongoDB (the original)",
              "Schema flexibility; a data migration was not needed because there was no production traffic (per the phase-6 doc)"
            ],
            [
              "Query layer",
              "Drizzle Why: repo: SQL-shaped API and readable SQL migrations, picked for learning; the plan admits Prisma is the safer career default",
              "Prisma, TypeORM",
              "Less tooling polish than Prisma"
            ],
            [
              "Where state lives",
              "Postgres for durable rows, Redis for expiring and hot data Why: repo: TTL-native, atomic scripts and GETDEL, shared limiter counters",
              "Everything in Postgres with a cleanup job",
              "A second stateful dependency; Redis down breaks protected routes"
            ],
            [
              "Access token model",
              "Short JWT plus a per-request session lookup Why: Instant revocation (inferred; the code does the lookup on every request)",
              "Pure stateless JWT",
              "One Postgres read and one Redis read per request; the token is no longer self-contained"
            ],
            [
              "Token storage",
              "Access token in memory, refresh token in an httpOnly cookie Why: repo: store.ts comments cite XSS theft from storage",
              "localStorage for both",
              "A refresh call on every page load; cookie and cross-site complications"
            ],
            [
              "Refresh safety",
              "Lua compare-and-rotate in Redis Why: repo: comment says two requests could both pass the check",
              "Read, compare, write in Node",
              "Logic in a Lua string; test needed (one exists)"
            ],
            [
              "Authorization",
              "Static role to permission map in code, roleGuard in controllers Why: Simple and testable (inferred)",
              "Permissions read from the roles table; route-level middleware",
              "Changing a role's permissions needs a deploy; the table column is unused; guards can be forgotten on a new route"
            ],
            [
              "API exposure",
              "Browser calls the ALB directly Why: repo: avoid caching cookie-authenticated responses at the edge",
              "Proxy /api through CloudFront",
              "Cross-origin calls, CORS with credentials, SameSite friction, a self-signed cert the browser must trust"
            ],
            [
              "Compute",
              "ECS Fargate Why: No servers to patch; long-lived DB pool suits a container (inferred)",
              "EKS, EC2, Lambda",
              "Higher unit cost than EC2; NAT gateway cost for outbound calls"
            ],
            [
              "Environments",
              "One, named dev; NAT shared by both AZs Why: repo: example tfvars carries a cost note about the NAT",
              "Dev, staging and prod; one NAT per AZ",
              "No safe place to test an infra change before it touches the only environment"
            ],
            [
              "Testing",
              "Real Postgres and Redis through Testcontainers, files run sequentially Why: repo: vitest config comments; the Mongo-era mock suites were deleted at cutover",
              "Mocks, in-memory fakes",
              "Slower runs; need Docker in CI"
            ],
            [
              "Health endpoint",
              "/health checks Postgres and Redis Why: repo: comment says the ALB should stop routing to a task that lost its database",
              "Process-only liveness",
              "A Redis or Postgres blip marks every task unhealthy at once (inferred; not tested)"
            ]
          ],
          "caption": "Trade-offs. Why marked repo is stated in the repo; the rest is inferred."
        },
        {
          "type": "table",
          "head": [
            "Trade-off",
            "How to say it"
          ],
          "rows": [
            [
              "Primary store",
              "\"The data is relational, so I moved to Postgres.\""
            ],
            [
              "Where state lives",
              "\"Right store for each kind of data, and I know the cost.\""
            ],
            [
              "Access token model",
              "\"I traded some latency for revocation.\""
            ],
            [
              "Refresh safety",
              "\"The check and the write have to be one atomic step.\""
            ],
            [
              "Authorization",
              "\"Fixed roles for now; DB-driven when custom roles are needed.\""
            ],
            [
              "API exposure",
              "\"Deliberate, with a known cookie caveat I would fix with one custom domain.\""
            ]
          ],
          "caption": "The six trade-offs worth rehearsing."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: the one-sentence form of any trade-off",
          "text": "Name what you chose, what you gave up, and the condition that would flip the decision. For example: stateful sessions over stateless tokens, at the cost of a lookup per request, until request volume makes that lookup the bottleneck. Practise it on three rows from the table."
        }
      ]
    },
    {
      "id": "failure-testing-ops",
      "title": "9. Failure modes, testing and operations",
      "blocks": [
        {
          "type": "table",
          "head": [
            "What breaks",
            "How it shows up",
            "What the code does",
            "Status"
          ],
          "rows": [
            [
              "Redis unreachable",
              "Protected routes and the rate limiter error; /health reports DEGRADED",
              "ioredis error listener logs and does not crash; requests fail with 500",
              "From reading, not tested"
            ],
            [
              "Postgres unreachable at boot",
              "Process exits with an error before listening",
              "Ping before app.listen; ECS restarts the task",
              "Read in index.ts"
            ],
            [
              "Bad production config",
              "Boot refuses and logs the list of problems",
              "Missing, CHANGE_ME or localhost values fail; unit-tested",
              "Unit test exists (tests/unit/config/production-config.test.ts)"
            ],
            [
              "Two tabs refresh at once",
              "One gets rotated, the other gets reused and the session dies",
              "Atomic Lua rotation",
              "Integration test exists"
            ],
            [
              "Stolen refresh token reused",
              "401 and session deleted",
              "reused outcome calls invalidateSession",
              "Integration test exists"
            ],
            [
              "Slow or dead mail provider",
              "Registration still succeeds; reset says sent even if it was not",
              "Email failure is logged and swallowed",
              "Read in email.provider.ts"
            ],
            [
              "Bad deploy",
              "ALB 5xx, unhealthy hosts, CPU, memory and no-running-tasks alarms, but only when enable_ecs_alarms is true (default false; the example tfvars sets true)",
              "ECS circuit breaker rolls back a failing deployment",
              "Configured; never observed"
            ],
            [
              "Refresh cookie rejected",
              "Login works, then the user is signed out on reload or after 15 minutes; /auth/refresh returns 401 (no cookie sent)",
              "None; the client redirects to /sign-in",
              "Likeliest failure as deployed (section 6.4); not observed"
            ],
            [
              "Frontend rollback",
              "Open tabs fail to load old hashed chunks after a rollback",
              "rollback.yml syncs with --delete",
              "Read in the workflow"
            ],
            [
              "Bad migration",
              "Migration task exits non-zero, service not updated",
              "deploy-backend stops before update-service",
              "Read in workflow"
            ]
          ],
          "caption": "Failure modes. Nothing here was run; Status says whether the claim is configured, covered by a test file, or only read."
        },
        {
          "type": "table",
          "head": [
            "Layer",
            "Approx. count of it( calls",
            "What it covers"
          ],
          "rows": [
            [
              "Backend unit",
              "203 in 20 files",
              "Config, production-config, validation schemas, jwt, bcrypt, role map, roleGuard, logger, request id, error handler, providers"
            ],
            [
              "Backend integration",
              "102 in 10 files",
              "Each service against real Postgres and Redis, including session, token and cache services"
            ],
            [
              "Backend e2e",
              "51 in 7 files",
              "supertest against buildApp with real stores: full register, login, refresh, logout lifecycle; password reset; contract shapes"
            ],
            [
              "Frontend",
              "70 in 22 files",
              "Auth provider, axios client, api layer, routes, forms, permission hook and HOC, account cards, task row actions"
            ]
          ],
          "caption": "Tests. Counting method and caveats are in the last row of the gaps table (section 10)."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export const resetDatabase = async (): Promise<void> => {\n  await db.execute(\n    `TRUNCATE TABLE tasks, accounts, workspace_members, projects, workspaces, users RESTART IDENTITY CASCADE`\n  );\n};\nexport const resetRedis = async (): Promise<void> => { await redis.flushall(); };\n\nbeforeEach(async () => { await resetDatabase(); await resetRedis(); });",
          "caption": "backend/tests/setup/reset-between-tests.ts, condensed. Containers start once in global-setup.ts; every test gets empty tables and an empty Redis, and roles stay seeded. Files run one after another (fileParallelism false) because they share the containers."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "const REDACT_PATHS = [\n  \"req.headers.authorization\",\n  \"req.headers.cookie\",\n  'res.headers[\"set-cookie\"]',\n];\n\nexport const createLogger = (\n  destination?: DestinationStream,\n  level: Level | LevelWithSilent = config.NODE_ENV === \"test\" ? \"silent\" : \"info\"\n): pino.Logger =>\n  pino({ level, redact: { paths: REDACT_PATHS, censor: \"[Redacted]\" } }, destination);\n\nexport const logger = createLogger();",
          "caption": "backend/src/utils/logger.ts:7, comments removed. Added in commit ff3611f: pino-http logs full headers by default, which would put bearer tokens and refresh cookies into CloudWatch. Level is silent when NODE_ENV is test, otherwise info."
        },
        {
          "type": "list",
          "items": [
            "CI gates: lint, npm audit at high severity, migration drift check, type-checked build, coverage thresholds (90 statements, 85 branches, 90 functions, 90 lines), image scan on the PR and again in ECR before latest moves, Gitleaks on full history, tfsec and terraform validate on infra changes.",
            "Dependency state, from commit messages and not re-run: commit 93ad584 says backend vulnerabilities went from 22 to 3 moderate (swagger-jsdoc, no upstream fix, docs disabled in production) and 9ed81d7 says client production vulnerabilities went from 18 to 0.",
            "Observability that exists: JSON logs with request id and redaction to CloudWatch, a Prometheus endpoint with request duration, in-flight and pg pool gauges, CloudWatch alarms on ALB 5xx, unhealthy hosts, ECS CPU, memory and zero running tasks (only when enable_ecs_alarms is true, default false), an SNS topic for alerts, an optional budget alert.",
            "Observability that does not exist: a Prometheus server or Grafana in infra, distributed tracing, an error tracker, dashboards, and any recorded load-test results.",
            "Rollback: the ECS circuit breaker automatically, and a manual rollback workflow with two caveats (section 6.6). A bad migration is not undone by rolling back code."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: run it yourself before the interview",
          "text": "With Docker running, run npm run test:coverage in backend and read the final table. You then own a real coverage figure instead of the threshold. The repo's coverage folder is stale: it predates the migration and still lists a models directory."
        }
      ]
    },
    {
      "id": "known-gaps",
      "title": "10. Known gaps and honest limits",
      "blocks": [
        {
          "type": "p",
          "text": "Everything here is either visible in the repo or follows directly from code I read. Where I could not run a thing, the last column says so. Raise the first three yourself in an interview; they are the ones a careful reviewer finds in ten minutes."
        },
        {
          "type": "table",
          "head": [
            "Gap",
            "Evidence",
            "Status"
          ],
          "rows": [
            [
              "Atomic refresh rotation, reclaiming unverified accounts, per-user single live reset link and session-set TTL are uncommitted",
              "git status shows six modified files; the diff adds them",
              "Commit and push before you present"
            ],
            [
              "Docs and comments still describe MongoDB",
              "README.md lists Mongoose and Passport.js and port 5000; docs/Architecture.md, infra/README.md, a comment in infra/modules/ecs/main.tf and terraform.tfvars.example (mongo_uri, database_port 27017, app_port 3000) predate the migration",
              "Stale; real behaviour is in the code"
            ],
            [
              "Postgres and Redis are not provisioned by Terraform",
              "No RDS or ElastiCache resource anywhere; URLs are SSM parameters whose values are set by hand",
              "By design today; hosting is unknown to me"
            ],
            [
              "Refresh cookie Domain mismatch, SameSite=Lax across sites, and a self-signed ALB certificate",
              "bootstrap.tf:30 sets the cookie domain to the CloudFront host while the API sets it from the ALB host; SPA and API are different sites; the acm module generates a self-signed cert (section 6.4)",
              "The likeliest reason sign-in fails as deployed; unverified in a browser"
            ],
            [
              "Deploy trust and rollback bugs",
              "OIDC subject pinned to the main ref; rollback.yml calls update-service without a task definition and syncs the frontend with --delete; alarms exist only when enable_ecs_alarms is true (default false)",
              "Found by reading; no workflow was run"
            ],
            [
              "Redis is a hard dependency",
              "authenticate and the limiter use Redis on every request",
              "Single point of failure; no fallback"
            ],
            [
              "No jti in JWTs",
              "Payload is userId, sessionId plus iat and exp. Two tokens minted for the same session in the same second are byte-identical",
              "Edge case from reading; not tested"
            ],
            [
              "cacheAside is dead code",
              "grep finds no caller outside redis/cache.ts and its test",
              "Do not claim a caching layer"
            ],
            [
              "roles.permissions column is unused",
              "roleGuard reads the in-code map only; ADD_MEMBER and CREATE_WORKSPACE are never checked",
              "Say static RBAC"
            ],
            [
              "No ownership transfer endpoint",
              "Services say \"Transfer ownership first\" but no route does it",
              "An owner cannot leave or be demoted"
            ],
            [
              "One environment, no staging",
              "infra/environments/ has only dev; the profile is named prod-terraform",
              "Say so"
            ],
            [
              "Load testing",
              "k6 suite and README exist; no saved results",
              "Never quote a throughput or latency figure"
            ],
            [
              "Authorship and history",
              "14 of 450 commits carry a Claude co-author trailer; the root commit is titled reset main history",
              "See section 12"
            ],
            [
              "Test numbers are counts, not results",
              "Counted with grep -cE '^\\s*(it|test)(\\.each)?\\(' per file and summed, so it.each counts once; a different pattern gives slightly different totals (for example 201 or 203 backend unit, 70 or 72 client). The suite needs Docker and was not run; coverage thresholds are gates, measured coverage is unknown; the k6 suite has no saved results",
              "Quote them as approximate, or run the suite and quote that"
            ]
          ],
          "caption": "Gaps."
        },
        {
          "type": "table",
          "head": [
            "Resume says",
            "The repo shows",
            "Checkable in the repo",
            "Say this"
          ],
          "rows": [
            [
              "AstriX: MongoDB",
              "Mongoose until commit 3e75712 (2026-09-18), then Postgres, Drizzle and Redis; no Mongo dependency remains",
              "Yes, git history and package.json",
              "Section 12 has the exact words. Update the resume line"
            ],
            [
              "40 REST endpoints",
              "Counted from the six route files: auth 14, workspace 11, project 6, task 5, user 3, member 1 equals 40. /health and /metrics are extra and /api/docs is off in production",
              "Yes, route files",
              "Correct as written"
            ],
            [
              "3 roles",
              "OWNER, ADMIN, MEMBER with 14 permissions",
              "Yes",
              "Correct"
            ],
            [
              "Dual-token JWT, rotation, server-side revocation, reuse detection",
              "All present; the atomic version is uncommitted",
              "Yes",
              "Correct once committed"
            ],
            [
              "Google OAuth 2.0 with CSRF state validation",
              "Present: random state in a 10-minute cookie, compared in the callback",
              "Yes",
              "Correct"
            ],
            [
              "Granular RBAC middleware",
              "roleGuard is a function called inside controllers, not middleware",
              "Yes",
              "Say RBAC enforced in controllers"
            ],
            [
              "ECS Fargate, ALB, VPC, S3, CloudFront via modular Terraform",
              "All defined in modules; whether applied is unknown",
              "Defined: yes. Applied: no",
              "Say defined and provisioned in Terraform; confirm it was applied"
            ],
            [
              "Skills: DynamoDB",
              "Only the terraform-locks state table",
              "Absence of other use: yes. Any other work: no",
              "Used for Terraform state locking; nothing built on it"
            ],
            [
              "Skills: SQS, EventBridge",
              "No resource, no client, no mention outside docs",
              "Absence in this repo: yes. Other work: no",
              "Studied, not used in this project"
            ],
            [
              "Skills: SNS",
              "One topic for alarm and budget notifications",
              "Yes",
              "Used for alerts only"
            ],
            [
              "Skills: Lambda",
              "IAM role, security group and optional ECR repo scaffolding; no function",
              "Yes",
              "Scaffolding only"
            ],
            [
              "Skills: microservices, event-driven",
              "A monolith; the README lists Kafka and Go services as future ideas",
              "Yes",
              "Do not claim from this project"
            ],
            [
              "AWS Community Builders",
              "Not in the repo. The resume text is cut off at Builde",
              "No",
              "A programme, not a certification; fix the line"
            ],
            [
              "Code Reviews",
              "One author; CODEOWNERS lists one owner; one merge commit (919e397)",
              "No",
              "Only claim reviews you can name"
            ]
          ],
          "caption": "Resume text is from tasks/interview-resume.md, a pasted copy that lives outside the repo. The third column says whether the repo itself can confirm or refute the row."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Open item: three facts only you know",
          "text": "Confirm: (1) whether the dev environment is applied and serving, and the real Postgres and Redis hosts; (2) whether Google sign-in and refresh have ever worked from the CloudFront origin; (3) whether any deploy workflow has completed a run. If any answer is no, change \"I deployed\" to \"I defined the deployment in Terraform and workflows\" in your spoken scripts."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Simulated, synthetic and unrun",
          "text": "No number in this guide comes from a simulation or a run. Counts are read from files and git, configured values are defaults that the deployed environment may override, and the test row above explains the counting. Never quote a throughput, latency, uptime or coverage figure."
        }
      ]
    },
    {
      "id": "hard-points",
      "title": "11. Hard points and how to land them",
      "blocks": [
        {
          "type": "p",
          "text": "Six places where an interviewer pushes. Each entry is a statement you can say, in the order that works: the claim, the mechanism, the cost. None of them needs a number you have not measured."
        },
        {
          "type": "table",
          "head": [
            "Hard point",
            "Say this",
            "Where to point"
          ],
          "rows": [
            [
              "Why Postgres over Mongo",
              "The domain is relational: a user belongs to many workspaces through a membership row, tasks belong to a project and a workspace, and deleting a project must remove its tasks. Foreign keys, cascades, unique pairs and transactions enforce those rules in the database instead of in service code. Mongo would also have worked, so the gain is integrity and SQL aggregates, not new capability. The migration notes also state a learning goal, and it is honest to say so.",
              "db/schema.ts:129 and :190; backend/migrations/PLAN.md"
            ],
            [
              "Why server-side sessions with JWT",
              "The JWT gives a standard, cheaply verified token. The session gives revocation. The access token carries only a user id and a session id; each request verifies the signature, then checks that the user is active in Postgres and the session is valid in Redis. Logout, device revoke and password change therefore take effect on the next request. The cost is two reads per request, and the design is closer to sessions with a JWT wrapper than to stateless JWT. Say that plainly.",
              "auth.middleware.ts:10; authenticateAccessTokenService in auth.service.ts"
            ],
            [
              "Rotation, reuse detection, and what the atomic fix changes",
              "Each refresh presents the cookie token. The server hashes it and compares with the hash stored on the session. A match stores the hash of the new token and returns a new pair. A mismatch means a spent token came back, so two parties hold copies, and the session is deleted. Only hashes are stored. In HEAD the compare happens in Node and the write is a separate call, so two simultaneous refreshes could both match and both succeed. The uncommitted change moves compare and write into one Redis Lua script, so exactly one wins and the other is treated as reuse. Reuse detection exists in both versions; atomicity is what changes.",
              "session.service.ts COMPARE_AND_ROTATE; test: exactly one of two concurrent refreshes wins"
            ],
            [
              "Why roleGuard lives in controllers",
              "The permission depends on the workspace in the URL, and the role is a row looked up per workspace, so a middleware mounted before routing cannot know it. Doing the lookup and the guard in the controller keeps request data and decision together, and roleGuard is a pure function that is easy to unit test. The cost is that every new endpoint must remember two lines and forgetting them fails open. A requirePermission middleware factory on the route would make omission visible.",
              "task.controller.ts:25; roleGuard.ts:5"
            ],
            [
              "Access token expires mid-request",
              "Expiry is checked only when a request enters authenticate. A request already past that point finishes normally. A request arriving with an expired token gets a 401 before any controller runs, so nothing was executed and a retry is safe even for a POST. The axios interceptor sees the 401, makes one refresh call with the cookie, stores the new access token and replays the request once. Other requests that fail meanwhile queue behind that single refresh. If the refresh fails, the store is cleared and the user goes to sign-in.",
              "axios-client.ts:52; auth.middleware.ts:10"
            ],
            [
              "How you would scale it",
              "The API tasks hold no state, so more tasks is a setting: autoscaling is already defined on CPU and memory. The first limits are shared: one Postgres read and one Redis read on every request, a pool of 15 connections per task against the database's connection ceiling, and a single Redis node that is also the limiter and session store. Next steps, in order: cache the user check, add a connection pooler, move Redis to a replicated service, switch offset pagination to keyset on the task list, and send email from a queue instead of the request. These are proposals; nothing here has been load tested.",
              "app.config.ts pool defaults; services/task.service.ts getAllTasksService"
            ]
          ],
          "caption": "Hard points. Each row is a statement, not a script to memorise."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: deliver one row in 30 seconds",
          "text": "Pick a row, say the claim, the mechanism and the cost in that order, then stop. The stop is the skill: an interviewer who wants more will ask for the next layer."
        }
      ]
    },
    {
      "id": "interview-playbook",
      "title": "12. How to explain it in an interview",
      "blocks": [
        {
          "type": "p",
          "text": "A good walkthrough is a path, not a tour. Follow this order and let the interviewer pull you sideways."
        },
        {
          "type": "list",
          "items": [
            "Product in two sentences, then the one diagram from section 2.",
            "The split: Postgres for durable data, Redis for expiring and hot data.",
            "Auth, in depth, because it is the strongest part: tokens, sessions, rotation, reuse.",
            "Authorization: roles, permissions, the workspace-scoped checks.",
            "Delivery: Terraform modules, the deploy ordering, the gates.",
            "What is not done, and what you would do next, before they ask."
          ],
          "ordered": true
        },
        {
          "type": "table",
          "head": [
            "Lead with (5)",
            "Backed by",
            "Caveat to hold"
          ],
          "rows": [
            [
              "Refresh rotation done atomically in Redis, with reuse detection",
              "session.service.ts, auth.service.ts, the concurrent test",
              "Commit it first (section 10)"
            ],
            [
              "Revocation that works because access tokens are checked against a session",
              "authenticateAccessTokenService",
              "Costs a lookup per request"
            ],
            [
              "Workspace-scoped RBAC where the server is the authority",
              "roleGuard, member.service.ts, ownership checks in services",
              "Static map, 2 of 14 permissions unused"
            ],
            [
              "Tests on real Postgres and Redis, plus contract tests born from a real failure",
              "vitest.config.ts, contract.e2e.test.ts",
              "Run the suite yourself first"
            ],
            [
              "A hardening pass with concrete fixes: tokens out of logs, refusing a bad production boot, restored unique constraints, gated deploys, drift check on migrations",
              "commits ff3611f, 17f29d2, 57d744a, d07170d",
              "These commits are Claude co-authored"
            ]
          ],
          "caption": "The five things to lead with."
        },
        {
          "type": "table",
          "head": [
            "Do not claim (5)",
            "Why",
            "Say instead"
          ],
          "rows": [
            [
              "MongoDB as the current datastore",
              "The repo has no Mongo dependency",
              "\"Started on MongoDB, now Postgres.\""
            ],
            [
              "RDS, ElastiCache or any named managed DB",
              "Not in the Terraform",
              "\"Managed Postgres and Redis provided outside the Terraform.\""
            ],
            [
              "Lambda, SQS, EventBridge, DynamoDB as used in AstriX",
              "No resource or code uses them",
              "\"Studied; AstriX uses DynamoDB only for the Terraform lock.\""
            ],
            [
              "Microservices, event-driven design, or production scale",
              "It is a monolith with no queue and no traffic evidence",
              "\"A modular monolith, by choice.\""
            ],
            [
              "Any throughput, latency, uptime or coverage figure",
              "None is measured or recorded",
              "\"The gate is 90 percent lines; I can run it for you.\""
            ]
          ],
          "caption": "The five things not to claim."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "The MongoDB question: exact words",
          "text": "If asked why the resume says MongoDB: \"That line lags the code. AstriX started on MongoDB with Mongoose. In September I migrated the data layer to PostgreSQL with Drizzle, and moved sessions, one-time tokens and rate-limit counters to Redis, because the data is relational and I wanted foreign keys, transactions and proper indexes. What is in the repo and in the Terraform today is Postgres and Redis. I should have updated the resume, and I am changing it.\" If pressed on data: \"There was no production traffic, so it was a schema and code cutover in one pass, not a live data migration.\" If asked whether you know MongoDB: \"I used it as the first store for AstriX, with Mongoose models, TTL indexes and an aggregation pipeline, and I know what I gave up leaving it. I would not call myself a MongoDB production expert.\" Fix the resume line to PostgreSQL, Redis and Drizzle before any interview."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Open item: the authorship answer",
          "text": "Confirm: which parts you wrote, which you directed and reviewed, and whether you can defend every file. Facts the repo shows: 14 of 450 commits carry a Co-Authored-By trailer for Claude. They are the root commit (reset main history), the AWS setup guide, the 141-file Mongo to Postgres migration commit 3e75712 on 2026-09-18, and 11 commits on 2026-11-18 (the hardening pass, the client contract fix and the e2e contract tests). The other 436 commits carry no trailer."
        },
        {
          "type": "p",
          "text": "What to say, if it matches your experience: \"I designed the system and the migration plan, and I used Claude Code as a pair for a lot of the implementation, notably the Postgres migration and the November hardening pass. The commits carry its co-author trailer. I can explain any file, and I verified the work with tests on real containers rather than trusting it.\" Do not say hand-written. If asked what went wrong, the true example is the schema port that dropped unique constraints, a real defect in the migration commit that was found later and fixed in commit 57d744a."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "The git history is not a timeline",
          "text": "The root commit, dated 2026-09-16, says reset main history. The 435 commits after it carry author and committer dates from 2026-01-05 to 2026-09-16, earlier than the root, and most touch one file each. Anyone reading git log will see that shape. Do not use commit dates to claim when you built something, and be ready to say how the history was produced."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Session (server-side)",
              "meaning": "A record in Redis that says this login is still valid. Deleting it logs the user out everywhere, even if a token has not expired."
            },
            {
              "term": "Refresh token rotation",
              "meaning": "Each refresh returns a new refresh token and invalidates the old one, so a copied token works at most once."
            },
            {
              "term": "Reuse detection",
              "meaning": "Noticing that an already-spent refresh token was presented, which means two parties hold copies, and killing the session."
            },
            {
              "term": "Compare-and-swap",
              "meaning": "Change a value only if it still equals what you expect, as one indivisible step. The Lua script does this in Redis."
            },
            {
              "term": "RBAC",
              "meaning": "Role-based access control: permissions attach to roles, and users get roles. Here a role is per workspace."
            },
            {
              "term": "CSRF state",
              "meaning": "A random value stored before redirecting to Google and checked on return, so only the browser that started the flow can finish it."
            }
          ]
        }
      ]
    },
    {
      "id": "cheat-sheet",
      "title": "13. Cheat sheet",
      "blocks": [
        {
          "type": "p",
          "text": "Every number below is a count or a configured value read from the repo. None is synthetic. Where a value is a default that the deployed environment may override, it says so."
        },
        {
          "type": "table",
          "head": [
            "Fact",
            "Value",
            "How it was obtained"
          ],
          "rows": [
            [
              "REST endpoints under /api",
              "40 (auth 14, workspace 11, project 6, task 5, user 3, member 1)",
              "Counted router method calls in six route files. 9 public, 31 behind authenticate"
            ],
            [
              "Extra HTTP routes",
              "/health, /metrics, and /api/docs outside production",
              "app.ts"
            ],
            [
              "Roles and permissions",
              "3 roles, 14 permissions; OWNER 14, ADMIN 9, MEMBER 3",
              "role-permission.ts"
            ],
            [
              "Tables, enums, migrations",
              "7 tables, 5 enums, 4 migrations (0000 to 0003)",
              "schema.ts, migrations folder"
            ],
            [
              "Token lifetimes",
              "Access 15m, refresh 7d, reset 30m, email verify 24h, session TTL 7d, OAuth state cookie 10m",
              "app.config.ts, session.service.ts, auth.route.ts"
            ],
            [
              "Password hashing",
              "bcrypt cost 10",
              "bcrypt.ts"
            ],
            [
              "Rate limits per 15 minutes per IP",
              "api 300, auth 5 (failed only, shared by login and register), refresh 30, password-reset 5, oauth 20, email-verification 5, change-password 10, delete-account 5",
              "app.config.ts, auth.route.ts, user.route.ts"
            ],
            [
              "DB pool",
              "max 15, min 2 per task (defaults)",
              "app.config.ts"
            ],
            [
              "Backend tests",
              "about 356 it calls (unit 203, integration 102, e2e 51) in 37 files",
              "Counting method in section 10"
            ],
            [
              "Frontend tests",
              "about 70 it calls in 22 files",
              "Counting method in section 10"
            ],
            [
              "Coverage gate",
              "90 statements, 85 branches, 90 functions, 90 lines (backend)",
              "vitest.config.ts"
            ],
            [
              "Commits",
              "450 total, 14 with a Claude co-author trailer",
              "git log in the repo"
            ],
            [
              "ECS sizing (defaults)",
              "512 CPU, 1024 MiB, desired 2, autoscale 1 to 4 at 70 percent CPU and 80 percent memory",
              "variables.tf; deployed values unknown"
            ]
          ],
          "caption": "Numbers."
        },
        {
          "type": "p",
          "text": "One-liners to remember. Postgres for rows, Redis for expiry. Token is a ticket, the session is the turnstile. Refresh tokens are single-use and the swap is atomic. Roles are looked up per workspace per request, and the token never carries a role. Scan before latest, migrate before roll, assets before index. The API is on the ALB, not behind CloudFront. Started on MongoDB, now Postgres."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Express: error handling",
      "url": "https://expressjs.com/en/guide/error-handling.html",
      "note": "How errors thrown in route handlers reach a four-argument error middleware; the basis of asyncHandler plus errorHandler."
    },
    {
      "title": "Drizzle ORM documentation",
      "url": "https://orm.drizzle.team/docs/overview",
      "note": "Schema definition, query builder, transactions and drizzle-kit migrations as used in db/schema.ts and the migrations folder."
    },
    {
      "title": "Redis: EVAL command",
      "url": "https://redis.io/docs/latest/commands/eval/",
      "note": "Scripts execute atomically, which is the property the refresh-token compare-and-rotate relies on."
    },
    {
      "title": "Redis: GETDEL command",
      "url": "https://redis.io/docs/latest/commands/getdel/",
      "note": "Atomic fetch-and-delete used to make reset and verification tokens single-use."
    },
    {
      "title": "RFC 9700: Best Current Practice for OAuth 2.0 Security",
      "url": "https://www.rfc-editor.org/rfc/rfc9700",
      "note": "Covers refresh token rotation and reuse handling, and the state parameter for CSRF protection in authorization-code flows."
    },
    {
      "title": "Google: OAuth 2.0 for web server applications",
      "url": "https://developers.google.com/identity/protocols/oauth2/web-server",
      "note": "The authorization-code flow, state parameter and token exchange implemented in google.provider.ts."
    },
    {
      "title": "OWASP Session Management Cheat Sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html",
      "note": "Server-side session invalidation, cookie attributes and why logout must be enforced on the server."
    },
    {
      "title": "MDN: Set-Cookie, SameSite attribute",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie",
      "note": "What Lax, Strict and None mean, and why a Lax cookie is not sent on cross-site XHR, which matters for the SPA on CloudFront and API on the ALB."
    },
    {
      "title": "Amazon ECS on AWS Fargate",
      "url": "https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html",
      "note": "Fargate task sizing, networking and the execution role versus task role distinction used in modules/ecs."
    },
    {
      "title": "GitHub Docs: OpenID Connect in Amazon Web Services",
      "url": "https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services",
      "note": "Trust policy and subject claim formats, including environment-scoped subjects relevant to the deploy role."
    },
    {
      "title": "Terraform: S3 backend",
      "url": "https://developer.hashicorp.com/terraform/language/backend/s3",
      "note": "Remote state in S3 with a DynamoDB lock table, as configured in infra/environments/dev/backend.tf."
    },
    {
      "title": "CloudFront: restricting access to an S3 origin (OAC)",
      "url": "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html",
      "note": "Origin access control that keeps the frontend bucket private."
    },
    {
      "title": "TanStack Query overview",
      "url": "https://tanstack.com/query/latest/docs/framework/react/overview",
      "note": "Server-state caching, staleTime and retry semantics used by the client hooks."
    },
    {
      "title": "Testcontainers for Node.js",
      "url": "https://node.testcontainers.org/",
      "note": "Starting real Postgres and Redis containers for the backend test suite."
    }
  ]
}
