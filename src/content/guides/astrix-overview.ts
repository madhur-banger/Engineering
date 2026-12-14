import type { Guide } from '../guide-schema'

// Source: Desktop/astrix/docs/interview-guide/00-overview-and-project-story.md, spot-checked against the AstriX repo at
// HEAD 80a5545 (read-only). Snippets are shortened from the real files and carry path:line. Nothing here claims users,
// traffic or uptime: the source states none.
export const guide: Guide = {
  slug: 'astrix-overview',
  readingMinutes: 45,
  intro: `AstriX is a Jira-style workspace, project and task manager: a React single-page app talking to an Express and TypeScript API, with Postgres for durable data, Redis for anything that expires or needs an atomic step, and AWS infrastructure described in Terraform. A user signs up, gets a workspace, creates projects and tasks, and invites other people whose abilities are decided by a role on their membership.\n\nThis guide is the map of the whole system. It gives you the project in three spoken lengths (30 seconds, 2 minutes, 5 minutes), then what exists and what does not, why each technology was chosen and what the alternatives were, the architecture and the layers inside the API, the data model, the environments and every configuration variable, ten request flows traced from the browser to the databases and back, the story of how the project got here including the mistakes, a glossary, the project-level answers you will be asked for, and the ranked weak spots. The detailed treatments of auth, data, the API pipeline, the frontend, infrastructure, CI/CD and testing live in the sibling guides.\n\nTwo habits run through it. First, everything is grounded in the code, with file and line references, and where older documents (the README, the architecture doc, the infra README) disagree with the code, this guide says so and trusts the code. Second, it keeps the honest limits in: one environment, a self-signed certificate, a cookie topology that is unverified in the deployed setup. Naming them first is a strength in an interview, not a weakness.`,
  sections: [
    {
      id: 'orientation',
      title: '1. What AstriX is and the vocabulary you need first',
      blocks: [
        {
          type: 'p',
          text: `The domain is a chain: **user, workspace, project, task**. A user belongs to many workspaces through a membership row that carries a role. A workspace is the tenant boundary: it owns projects, tasks, members and an invite code. A task has a status (BACKLOG, TODO, IN_PROGRESS, IN_REVIEW, DONE), a priority, an optional assignee, a due date and a generated task code. Around that sit a dashboard with analytics, a filterable and paginated task table, member management, regenerable invite links, a list of active sessions with log out everywhere, password reset, email verification and Google sign-in.`,
        },
        {
          type: 'p',
          text: `The codebase is one monorepo with three parts: \`backend/\` (Express and TypeScript, its own Dockerfile), \`client/\` (React 18 and Vite) and \`infra/\` (Terraform modules and one root module named dev), plus GitHub Actions workflows and a \`docs/\` folder. The backend has 64 TypeScript files under \`src\`, the client 159, and the test suites hold 20 unit, 10 integration and 7 end-to-end backend files plus 22 client test files, as counted in the source guide.`,
        },
        {
          type: 'terms',
          items: [
            { term: 'Tenant / workspace', meaning: 'The isolation boundary. Every project, task and member belongs to exactly one workspace, and every tenant query filters by the workspace id the caller was authorised for.' },
            { term: 'Role and permission', meaning: 'Three roles (OWNER, ADMIN, MEMBER) mapped in code to 14 permissions such as CREATE_TASK. A role guard throws 403 when the role lacks a required permission.' },
            { term: 'Access token', meaning: 'A 15 minute HS256 JWT carrying userId and sessionId. It lives only in JavaScript memory (a Zustand store) and travels in an Authorization header.' },
            { term: 'Refresh token', meaning: 'A 7 day JWT in an httpOnly cookie. It is single use: every refresh replaces it, and presenting an already replaced one kills the session.' },
            { term: 'Session', meaning: 'A Redis hash session:<uuid> holding user id, user agent, IP, a validity flag and the SHA-256 of the current refresh token. It is the server-side anchor that makes stateless JWTs revocable.' },
            { term: 'Lua compare-and-swap', meaning: 'A small Redis script that checks the stored refresh hash and replaces it in one atomic step, so two concurrent refreshes cannot both succeed.' },
            { term: 'GETDEL', meaning: 'A Redis command (6.2 and later) that returns a value and deletes the key atomically. It is how single-use reset and verification tokens are consumed.' },
            { term: 'Capability URL', meaning: 'A link whose unguessable code is itself the authorisation. The invite link is one: whoever has it can join as MEMBER.' },
            { term: 'IDOR', meaning: 'Insecure direct object reference: reaching another tenant\'s row by guessing its id. Prevented here by scoping every query by workspace id.' },
            { term: 'TOCTOU', meaning: 'Time-of-check to time-of-use race. A select that checks existence and a later insert can interleave with another request; a unique index is the real guard.' },
            { term: 'Expand and contract', meaning: 'Schema changes that stay compatible with the old code while it keeps serving: add first, switch the code, remove in a later release.' },
            { term: 'OIDC (CI)', meaning: 'GitHub issues a short-lived identity token that AWS IAM trusts to let a workflow assume a role, so no long-lived AWS keys are stored.' },
          ],
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Trust the code, not the README',
          text: `The README still names MongoDB, Mongoose and Passport, lists plural routes (/api/users, /api/workspaces) and Swagger on port 5000. None of that is true any more: the routes are singular, the default port is 8000 and the database is Postgres. The architecture doc and the infra README also still say Mongo. When asked, say the docs lag the migration and point at the code.`,
        },
      ],
    },
    {
      id: 'pitches',
      title: '2. The three pitches, as spoken scripts',
      blocks: [
        {
          type: 'p',
          text: `Say these out loud until they are boring. Each is a strict superset of the previous one, so you can stop at any point when the interviewer interrupts. The 30 second pitch hits four things: what it is (workspaces, projects, tasks, roles), the stack, the interesting part (auth) and the proof it is real (AWS, Terraform, CI/CD, a real migration).`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The 30-second pitch, to be spoken. About 110 words: say it at an unhurried pace and it lands in 35 to 45 seconds; trim a clause if you need a strict 30.',
          source: `"AstriX is a Jira-style workspace, project and task manager that I built
full stack. It is a React SPA talking to an Express and TypeScript API,
with Postgres through Drizzle for the data and Redis for sessions,
one-time tokens and rate limiting. Auth is a short-lived JWT plus a
rotating refresh token in an httpOnly cookie, with server-side sessions
so logout really revokes. It is deployed on AWS with Terraform: S3 and
CloudFront for the SPA, an ALB and ECS Fargate for the API, and GitHub
Actions with OIDC for CI/CD. I also migrated the whole data layer from
MongoDB to Postgres and Redis part-way through, which is where I learned
most."`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The 2-minute pitch, to be spoken. Product, backend, frontend, delivery, then the migration and the hardening pass.',
          source: `"AstriX is a multi-tenant project management app. A user signs up,
automatically gets a workspace, creates projects inside it and tasks
inside projects. Other people join through an invite link, and what they
can do is decided by a role in that workspace: OWNER, ADMIN or MEMBER,
each mapped to a static permission list.

The backend is a layered Express app in TypeScript: routes, then
controllers that validate with Zod, then services that talk to Postgres
through Drizzle. Every protected route goes through an authenticate
middleware that verifies the JWT, then checks the user in Postgres and
the session in Redis, so a stolen access token dies the moment the
session is revoked. Refresh tokens are single-use and rotate on every
refresh, with an atomic Lua compare-and-swap in Redis that detects reuse
and kills the session.

The frontend is React 18 with TanStack Query for server state and
Zustand for the in-memory access token. An axios interceptor
transparently refreshes on a 401 and queues concurrent requests behind
one refresh call.

It runs on AWS: the SPA in S3 behind CloudFront, the API as a container
on ECS Fargate behind an ALB in private subnets, secrets in SSM
Parameter Store, all of it in Terraform, deployed by GitHub Actions
through OIDC with no static AWS keys. A deploy gates on tests, scans the
image, runs migrations as a one-off ECS task, then rolls the service
with a circuit breaker.

It started on MongoDB. I did a phased migration to Postgres and Redis,
with testcontainers-based integration tests, and then a hardening pass:
I found and fixed tokens leaking into logs, lost unique constraints from
the port, and a production config that could silently boot pointing at
localhost."`,
        },
        {
          type: 'p',
          text: `The 5 minute pitch is five beats of about a minute each, and the order is the story. **Beat 1, product (45 s):** the domain chain, roles, task fields and the feature list. **Beat 2, architecture (75 s):** a deliberate monolith (one Express, one Postgres, one Redis) because of real transactions; Postgres for durable relational data, Redis for expiring or hot data; SPA and API on separate origins, with the API deliberately not behind the CDN so authenticated dynamic responses are never cached. **Beat 3, the interesting engineering (90 s):** auth, authorization and the failure posture. **Beat 4, delivery (60 s):** Terraform modules, OIDC, the gated deploy, scan before latest, migrations as a task, hashed assets before index.html. **Beat 5, honesty (30 s).**`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Beat 3 and beat 5 of the 5-minute pitch, the two beats that win or lose the interview.',
          source: `BEAT 3 (about 90 s)
"Three things I would call out. One, auth: access JWT of 15 minutes,
refresh JWT of 7 days in an httpOnly cookie, a Redis session behind
both, refresh rotation done by a Lua script so two concurrent refreshes
cannot both succeed, and reuse detection that invalidates the whole
session. Two, authorization: a static role to permission map and a
roleGuard, and every service query is scoped by workspace id so a user
cannot reach another tenant's rows by guessing a UUID. Three, the
failure posture: the app refuses to boot in production with missing or
localhost config, /health really round-trips Postgres and Redis,
SIGTERM drains connections, and logs redact authorization and cookie
headers."

BEAT 5 (about 30 s)
"What I know is not done: there is exactly one environment, named dev,
and it is the only one; the ALB cert is self-signed because I have no
domain yet; Redis being down takes the API down because limiter and
sessions both depend on it; and the frontend and API are on different
sites, which makes the refresh cookie behaviour something I would verify
against a real shared parent domain. I track these in PLAN.md."`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Why the honesty beat is not optional',
          text: `Interviewers go looking for the weaknesses anyway, and a candidate who names them first controls the framing. The source guide treats this as the line between a staff-level answer and a tutorial answer. Keep the wording as expectations where you have not observed the behaviour ("I would expect the refresh cookie to fail in the deployed topology") and as facts where you have read the code ("there is exactly one environment"). Replace [confirm: role, dates, team size] with what is true for you; the source does not state them.`,
        },
      ],
    },
    {
      id: 'features-stack',
      title: '3. Feature inventory and the stack, with reasons',
      blocks: [
        {
          type: 'p',
          text: `All routes mount under BASE_PATH (default /api). Only the auth routes are public, and each has its own rate limiter; every other router sits behind the authenticate middleware at the mount point. Outside the base path are two operational endpoints: /health (unauthenticated) and /metrics (a bearer token). Swagger at /api/docs is mounted only when NODE_ENV is not production.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/app.ts, the route mounts (about lines 198 to 206; the source guide cites 199-207 and the file is one line earlier now). Note authenticate at the mount point and the singular names.',
          source: `  // Auth routes (mostly public)
  app.use(BASE_PATH + "/auth", authRoutes);

  // Protected routes (require JWT)
  app.use(BASE_PATH + "/user", authenticate, userRoutes);
  app.use(BASE_PATH + "/workspace", authenticate, workspaceRoutes);
  app.use(BASE_PATH + "/project", authenticate, projectRoutes);
  app.use(BASE_PATH + "/task", authenticate, taskRoutes);
  app.use(BASE_PATH + "/member", authenticate, memberRoutes);`,
        },
        {
          type: 'table',
          caption: 'The API surface in one table (abridged from the source; every row verified against the route files).',
          head: ['Area', 'Notable routes', 'Guard and notes'],
          rows: [
            ['Auth', 'register, login, refresh, google, google/callback, forgot-password, reset-password, verify-email, change-password, logout, logout-all, sessions', 'Per-route Redis-backed limiters: auth 5 failures, refresh 30, OAuth 20, reset 5, verify 5, change-password 10. Register creates user, EMAIL account, workspace and OWNER membership in one transaction.'],
            ['User', 'GET/PATCH/DELETE /user/current', 'authenticate. Delete needs the password again and is blocked if you own workspaces.'],
            ['Workspace', 'create, update, delete, all, :id, members, analytics, change member role, remove member, leave, invite reset', 'Membership check then roleGuard. The members response carries the assignable roles.'],
            ['Member', 'POST /member/workspace/:inviteCode/join', 'authenticate only: the invite code is the authority.'],
            ['Project and task', 'create, update, delete, list (paginated), by id, analytics', 'Keyed by workspace id in the path; role guard in the controller; server-side filter by keyword, status, priority, assignee and project.'],
            ['Ops', 'GET /health, GET /metrics', 'health pings Postgres and Redis; metrics needs METRICS_AUTH_TOKEN in production.'],
          ],
        },
        {
          type: 'p',
          text: `What is explicitly not built: comments, attachments, notifications, an activity log, search, real-time (WebSocket), a background job queue, billing and a second environment. A \`cacheAside\` helper exists in the Redis services folder, but a search of the backend finds only its definition, so do not claim caching. The keyword filter is an ILIKE with percent signs around the term, which is a pattern match and not search.`,
        },
        {
          type: 'table',
          caption: 'Stack choices with the alternative you can say you weighed.',
          head: ['Choice', 'Why', 'Alternatives and cost'],
          rows: [
            ['Node 20, Express 4, TypeScript', 'One language across client and server; I control the middleware order, and the order is the design', 'Fastify (faster, schema-first), NestJS (structure, but heavy for one team), Go (no shared types)'],
            ['Postgres 16 and Drizzle', 'Relational domain with FKs, transactions, partial and composite indexes; SQL-shaped TypeScript with readable, hand-editable SQL migrations', 'Prisma (more hand-holding, engine binary), Kysely, MongoDB (what it started on). Cost: nullable joins and relations are on me'],
            ['Redis 7 and ioredis', 'TTL-native storage for sessions and tokens; Lua and GETDEL for atomic steps; limits shared across tasks', 'Memcached (no Lua or data structures), Postgres tables plus a sweeper. Cost: another stateful dependency'],
            ['Zod 4', 'One schema gives runtime validation and inferred types', 'Joi, class-validator, Yup'],
            ['HS256 JWT and bcryptjs (cost 10)', 'One service signs and verifies, so a shared secret suffices; bcryptjs is pure JS with no native build on Alpine', 'RS256 or EdDSA (needed only if other services verify), argon2id (stronger, native build). Cost 10 is the library default and low by current guidance'],
            ['pino, prom-client', 'JSON logs with a per-request id into CloudWatch; Prometheus-format metrics with bounded route labels', 'Winston; OpenTelemetry (heavier, no collector here). No scraper is deployed'],
            ['React 18, Vite, TanStack Query, Zustand, react-hook-form with Zod, Tailwind and Radix', 'Server state in Query, a tiny store only for the in-memory token and user, filters in the URL through nuqs', 'Redux Toolkit, SWR, Formik, Next.js (SSR not needed for an authenticated app)'],
            ['ECS Fargate, ALB, S3 and CloudFront with OAC, ECR, SSM, Terraform, GitHub Actions with OIDC', 'No servers to patch; cheap secrets; reviewable plans; no long-lived AWS keys', 'EKS (overkill), Lambda (a long-lived pg pool is awkward), Secrets Manager (rotation but costs more), CDK or Pulumi'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Say "externally managed", never "RDS" or "ElastiCache"',
          text: `Nothing in infra/ provisions Postgres or Redis. DATABASE_URL and REDIS_URL are SSM parameters created with a placeholder value and ignore_changes on the value; the operator sets the real connection strings out of band. RDS and ElastiCache are the roadmap's stated next step. Claiming them in an interview is claiming something the repository does not contain. Also note that infra docs and the header comment of the ECS module still mention MongoDB Atlas, and terraform.tfvars.example still carries mongo_uri and port 27017 from before the migration.`,
        },
      ],
    },
    {
      id: 'architecture',
      title: '4. Architecture, trust boundaries and the layers inside the API',
      blocks: [
        {
          type: 'p',
          text: `The browser reaches two separate origins directly. Static assets and index.html come from CloudFront, which reads a private S3 bucket through Origin Access Control and rewrites extension-less paths to /index.html so client-side routes work. API calls go straight to an Application Load Balancer, which forwards to Fargate tasks in private subnets. The API is deliberately not behind CloudFront: a CDN that caches a cookie-authenticated dynamic response can serve one user's response to another, and the comment block in the update-urls script says exactly that.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The picture, simplified from the source diagram. Two origins; the API path never touches the CDN.',
          source: `BROWSER (React SPA: access token in memory, refresh cookie from the API origin)
   |                                   |
   | static assets, index.html         | XHR /api/*  (CORS + credentials, Bearer JWT)
   v                                   v
CloudFront (OAC -> private S3)      ALB :443 TLS, health GET /health
                                       | HTTP, only from the ALB security group
                                       v
                          VPC 10.0.0.0/16, 2 AZs
                          private subnets: ECS Fargate tasks (Express)
                          512 CPU / 1024 MiB, autoscale 1..4
                             |                  |                |
                          Postgres 16        Redis 7       NAT -> Google, Resend
                          (external to TF)  (external)

Control plane: GitHub Actions --OIDC--> IAM role --> ECR, ECS, S3, CloudFront
Secrets: SSM SecureString (KMS CMK) -> ECS task definition secrets[]
Telemetry: stdout JSON -> CloudWatch Logs; /metrics exists, no scraper deployed`,
        },
        {
          type: 'table',
          caption: 'Trust boundaries: what crosses each and what protects it.',
          head: ['Boundary', 'Crosses', 'Protection in code or Terraform'],
          rows: [
            ['Internet to ALB', 'HTTPS requests and cookies', 'TLS 1.3/1.2 policy; ALB security group allows 80 and 443. The certificate is self-signed today (no domain)'],
            ['ALB to task', 'HTTP on the app port', 'Task security group accepts only the ALB security group; tasks in private subnets with no public IP'],
            ['Task to Postgres and Redis', 'SQL and Redis commands', 'Connection strings from SSM; pool bounded by PG_MAX_POOL_SIZE (15)'],
            ['Browser to API', 'Authorization header and refresh cookie', 'cors with an exact origin allow-list and credentials: true, allowed headers Content-Type and Authorization'],
            ['API to Google', 'Authorization code and client secret', 'Server-to-server HTTPS; state cookie against CSRF'],
            ['CI to AWS', 'Role assumption', 'GitHub OIDC with role-to-assume in every workflow, no static keys'],
          ],
        },
        {
          type: 'p',
          text: `Inside the API every request walks one pipeline, and the order is the design: helmet, then pino-http with a request id, then a metrics timer, then the JSON body parser (1 MB limit), cookies, CORS, the global rate limiter (300 per 15 minutes per IP, skipping /health), then /health and /metrics, then the routes, then a 404 handler and a final error handler that maps Zod errors to 400, AppError subclasses to their status, an oversized body to 413 and everything else to 500. The request id goes first so that every later log line carries it. CORS sits before the limiter so preflights are answered without spending quota.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/controllers/task.controller.ts:25-46 (shortened). The four stages every protected controller repeats: parse, resolve role, authorise, act.',
          source: `export const createTaskController = asyncHandler(async (req, res) => {
  const userId = req.user!.id;

  const body = createTaskSchema.parse(req.body);                       // 1. parse
  const projectId = projectIdSchema.parse(req.params.projectId);
  const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);

  const { role } = await getMemberRoleInWorkspace(userId, workspaceId); // 2. resolve role
  roleGuard(role, [Permissions.CREATE_TASK]);                          // 3. authorise

  const { task } = await createTaskService(workspaceId, projectId, userId, {  // 4. act
    ...body,
    taskCode: generateTaskCode(),
  });
  return res.status(HTTPSTATUS.OK).json({ message: "Task created successfully", task });
});`,
        },
        {
          type: 'p',
          text: `A Zod parse failure throws and becomes a 400. \`getMemberRoleInWorkspace\` throws 404 if the workspace does not exist and 401 if the caller is not a member. \`roleGuard\` throws 403 when the role's static permission list lacks a required permission. \`asyncHandler\` wraps each controller because Express 4 does not catch rejected promises from async handlers on its own. One more structural point: \`app.ts\` builds the app without calling listen, and \`index.ts\` owns the process lifecycle, so tests can assemble a fully wired app without opening a port.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Why a monolith, said the way the source says it',
          text: `Registration writes users, accounts, workspaces, workspace_members and updates users.current_workspace_id inside one Postgres transaction (auth.service.ts:98-128). Splitting that across services would turn an ACID transaction into a saga. Layering is by technical role, not by domain, so the honest label is a layered monolith, not a modular one. The migration plan states that no repository interfaces, dependency injection or composition root were added: services import the db directly, which gives simple code and simple tests against a real database at the price of swap-ability. The first sensible seam to cut later is email and notifications behind a queue-backed worker, not the core domain.`,
        },
      ],
    },
    {
      id: 'data-model',
      title: '5. The data model: seven tables, five enums, one Redis keyspace',
      blocks: [
        {
          type: 'p',
          text: `Postgres holds seven tables, defined in \`backend/src/db/schema.ts\` and created by four SQL migrations. Native Postgres enums (role name, permission, task status, task priority, OAuth provider) make bad values fail in the database, not only in Zod. IDs are Postgres-generated UUIDs: not guessable in URLs and generated without a round trip, at the cost of larger indexes and random insert locality.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Entity relationships and delete rules. CASCADE = child dies with parent; SET NULL = link cleared; NO ACTION = delete is refused while referenced.',
          source: `users 1--* accounts            (user_id CASCADE; unique (provider, provider_id))
users 1--* workspace_members   (user_id CASCADE)
workspaces 1--* workspace_members (workspace_id CASCADE; unique (user_id, workspace_id))
roles 1--* workspace_members   (role_id NO ACTION; roles.name unique)
workspaces 1--* projects       (workspace_id CASCADE; created_by NO ACTION)
projects 1--* tasks            (project_id CASCADE)
workspaces 1--* tasks          (workspace_id CASCADE, denormalised)
users 1--* tasks               (assigned_to SET NULL; created_by NO ACTION)
users *--1 workspaces          (current_workspace_id SET NULL; owner_id NO ACTION)`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/db/schema.ts:129-158 (shortened). The unique pair is the real guard behind the invite-join race; the index on workspace_id serves member lists.',
          source: `export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => roles.id),
  },
  (t) => ({
    userWorkspaceUnique: uniqueIndex("workspace_members_user_workspace_unique").on(t.userId, t.workspaceId),
    workspaceIdx: index("workspace_members_workspace_id_idx").on(t.workspaceId),
  })
);`,
        },
        {
          type: 'list',
          items: [
            `**workspace_id is denormalised onto tasks.** A task already reaches its workspace through its project, but storing it lets every query enforce tenancy and use composite indexes such as (workspace_id, created_at) without a join. The cost: the database does not enforce that tasks.workspace_id equals projects.workspace_id. The service checks it before insert. A composite foreign key (project_id, workspace_id) referencing a unique (id, workspace_id) on projects would make the database enforce it.`,
            `**Roles live in a table, permissions are authoritative in code.** roles.permissions is seeded from the static map, but authorisation reads the map in role-permission.ts and never the column. The table exists so membership can have a real foreign key and the client can list assignable roles. Changing permissions needs a deploy and the column can drift.`,
            `**Cascades do the delete work.** Deleting a workspace removes its members, projects and tasks atomically; deleting a project removes its tasks. Deleting a user who owns workspaces is blocked on purpose rather than cascaded, because silently deleting a workspace other people use would be worse.`,
            `**Indexes follow the query shapes:** (workspace_id, project_id), (workspace_id, status), (workspace_id, created_at), assigned_to, a unique task_code, plus single-column project_id and created_by indexes so project deletes and FK checks do not scan.`,
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why 3 hex characters lost data and 12 do not',
          text: `The first Drizzle port dropped the unique constraint on task_code, and task codes were 3 hex characters. 16^3 = 4,096 possible codes. The birthday approximation says a collision becomes about 50 percent likely after roughly 1.18 x sqrt(4,096) = 1.18 x 64 = about 75 tasks. So duplicates were not rare, they were inevitable, and with no unique index they were stored silently. The current code is "task-" plus 12 hex characters = 48 bits: 2^48 is about 2.8 x 10^14 codes, and a 50 percent collision needs roughly 1.18 x 2^24 = about 20 million tasks. The unique index still stays: probability is not a constraint. The invite code is 128 bits (16 random bytes), so guessing it is infeasible.`,
        },
        {
          type: 'p',
          text: `The repair is migration 0003, a hand-edited file. It first rewrites only the duplicated task codes and invite codes with a deterministic value derived from md5 of the row id (so existing references keep working), folds emails to lowercase where that cannot collide, and only then creates the unique indexes, so CREATE UNIQUE INDEX cannot fail mid-deploy. This is expand-then-enforce: repair the data, then tighten the schema. CI now guards the opposite mistake: the PR check runs \`drizzle-kit check\` and then \`drizzle-kit generate --name drift-check\` and fails if the migrations folder changes.`,
        },
        {
          type: 'table',
          caption: 'Everything that is not in Postgres: the Redis keyspace.',
          head: ['Key', 'Type', 'TTL', 'Purpose'],
          rows: [
            ['session:<uuid>', 'hash: userId, userAgent, ipAddress, isValid, refreshTokenHash, createdAt', '7 days, refreshed on rotation', 'The server-side session behind both JWTs'],
            ['user:<userId>:sessions', 'set of session ids', '7 days, refreshed on each new session', 'Device list and revoke-all. Sets have no per-member TTL, so list reads filter out dead ids'],
            ['pwreset:<sha256(token)> and pwreset:user:<userId>', 'string (userId; current token hash)', '30 minutes', 'Single-use reset token, one live token per user'],
            ['emailverify:<sha256(token)> and emailverify:user:<userId>', 'same shapes', '24 hours', 'Email verification'],
            ['ratelimit:<name>:<ip>', 'counters', '15 minute window', 'api, auth, refresh, password-reset, oauth, email-verification, change-password, delete-account'],
          ],
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/redis/session.service.ts:18-45 (shortened). MULTI/EXEC makes the four commands one isolated batch; it is not a rollback.',
          source: `export const createSession = async (params: {
  userId: string; userAgent: string | undefined; ipAddress: string | undefined; refreshTokenHash: string;
}): Promise<string> => {
  const sessionId = randomUUID();
  const key = "session:" + sessionId;

  await redis.multi()
    .hset(key, {
      userId: params.userId,
      userAgent: params.userAgent || "",
      ipAddress: params.ipAddress || "",
      isValid: "1",
      refreshTokenHash: params.refreshTokenHash,
      createdAt: new Date().toISOString(),
    })
    .expire(key, SESSION_TTL_SECONDS)
    .sadd(userSessionsKey(params.userId), sessionId)
    // The index has no per-member TTL; expiring it with the newest session
    // means it can't outlive every session it points at.
    .expire(userSessionsKey(params.userId), SESSION_TTL_SECONDS)
    .exec();
  return sessionId;
};`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A known inconsistency: the 7 days is hard-coded',
          text: `The session TTL is the literal 7 * 24 * 60 * 60 in session.service.ts, and the cookie maxAge is the literal 7 * 24 * 60 * 60 * 1000 in auth.controller.ts. JWT_REFRESH_TOKEN_EXPIRES_IN is configurable, but changing it changes neither. A comment on the TTL line acknowledges they only match the default. Derive both from config.`,
        },
      ],
    },
    {
      id: 'environments-config',
      title: '6. Environments and the configuration map',
      blocks: [
        {
          type: 'p',
          text: `There are three runtime settings worth separating. **Local development:** docker-compose runs only Postgres 16 and Redis 7, on host ports 55432 and 63790 so they do not collide with installed servers; the API and the SPA run on the host (API on 8000, Vite on 5173). Because app.config.ts defaults REDIS_URL to localhost 6379 and DATABASE_URL to an empty string, a local .env must set both to the compose ports. \`npm run db:deploy\` applies migrations and seeds roles, and it is the same entry point production runs as a one-off task.`,
        },
        {
          type: 'p',
          text: `**Test:** Vitest's global setup starts real postgres:16 and redis:7 containers with Testcontainers, runs the real migrations, seeds the roles and publishes the connection URLs into the environment. Tables are truncated and Redis flushed between tests, files run serially because they share containers, and coverage thresholds are 90 statements, 85 branches, 90 functions and 90 lines. **Production:** exactly one AWS environment, named dev, which is therefore the only one and de facto production.`,
        },
        {
          type: 'table',
          caption: 'Production on AWS (region us-east-1, resource prefix astrix-dev-*).',
          head: ['Concern', 'Value'],
          rows: [
            ['Network', 'VPC 10.0.0.0/16; public 10.0.1.0/24 and 10.0.2.0/24; private 10.0.10.0/24 and 10.0.20.0/24; one NAT gateway'],
            ['Compute', 'Fargate 512 CPU and 1024 MiB; desired count 2 (autoscaling owns it afterwards); scale 1 to 4; targets CPU 70 percent and memory 80 percent; scale-out cooldown 60 s, scale-in 300 s'],
            ['Health', 'ALB GET /health, 200-299, 30 s interval, healthy after 2 and unhealthy after 3; container check is wget --spider with startPeriod 60'],
            ['Rollout safety', 'deployment circuit breaker with rollback; minimum healthy 100 percent, maximum 200 percent'],
            ['Secrets', 'Sixteen SSM SecureString values injected as task-definition secrets[], encrypted with a customer-managed KMS key'],
            ['Logs', 'CloudWatch /ecs/astrix-dev-backend with a retention variable (7 days in the example)'],
            ['Frontend', 'Private S3 bucket, CloudFront with OAC, a response-headers policy and a viewer-request function for SPA routing'],
            ['Postgres and Redis', 'Externally managed; URLs live in SSM as CHANGE_ME until a human sets them'],
          ],
        },
        {
          type: 'p',
          text: `All backend configuration funnels through one module using a \`getEnv(key, default)\` helper that throws when a variable is unset and has no default. That is why the JWT secrets and the Google settings crash the boot when missing. Variables with local-dev defaults are a different risk: in production each default is a silent failure, so a second line of defence, the production config guard, rejects them.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/config/production-config.ts:5-43 (shortened). The CHANGE_ME placeholder is the bridge to Terraform: secrets are created with that value so real ones never land in state.',
          source: `const REQUIRED_IN_PRODUCTION = [
  "DATABASE_URL", "REDIS_URL", "RESEND_API_KEY", "METRICS_AUTH_TOKEN",
  "FRONTEND_ORIGIN", "FRONTEND_PASSWORD_RESET_URL", "FRONTEND_EMAIL_VERIFICATION_URL",
] as const;

const PLACEHOLDER = "CHANGE_ME";
const LOCALHOST = /\\/\\/(localhost|127\\.0\\.0\\.1)([:/]|$)/;

export const findProductionConfigProblems = (env: NodeJS.ProcessEnv): string[] => {
  if (env.NODE_ENV !== "production") return [];

  const missing = REQUIRED_IN_PRODUCTION
    .filter((key) => !env[key] || env[key] === PLACEHOLDER)
    .map((key) => key + " is not set");
  const local = MUST_NOT_BE_LOCALHOST
    .filter((key) => LOCALHOST.test(env[key] || ""))
    .map((key) => key + " points at localhost");

  return [...missing, ...local];
};`,
        },
        {
          type: 'table',
          caption: 'Backend variables (defaults from app.config.ts). "Prod guard" means the production guard rejects it when missing, placeholder or localhost.',
          head: ['Variable', 'Default', 'Boot behaviour', 'Notes'],
          rows: [
            ['NODE_ENV', 'development', 'optional', 'Gates cookie Secure, Swagger, error detail and the prod guard'],
            ['PORT, BASE_PATH', '8000, /api', 'optional', 'Terraform injects app_port (default 8080) as PORT'],
            ['DATABASE_URL, REDIS_URL', '"" and redis://localhost:6379', 'prod guard', 'SSM secrets in production'],
            ['PG_MAX_POOL_SIZE, PG_MIN_POOL_SIZE', '15, 2', 'optional', 'Nothing in Terraform sets them, so code defaults apply'],
            ['JWT_ACCESS_TOKEN_SECRET, JWT_REFRESH_TOKEN_SECRET', 'none', 'throws if unset', 'HS256 signing secrets, SSM'],
            ['JWT_ACCESS_TOKEN_EXPIRES_IN, JWT_REFRESH_TOKEN_EXPIRES_IN', '15m, 7d', 'optional', 'The 7d does not drive the session TTL or cookie maxAge'],
            ['PASSWORD_RESET_TOKEN_EXPIRES_IN, EMAIL_VERIFICATION_TOKEN_EXPIRES_IN', '30m, 24h', 'optional', 'Redis TTLs'],
            ['COOKIE_DOMAIN', 'unset (host-only cookie)', 'optional', 'Terraform sets the ALB name; update-urls.sh sets the CloudFront domain'],
            ['GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL', 'none', 'throws if unset', 'OAuth redirect_uri comes from here'],
            ['FRONTEND_ORIGIN', 'http://localhost:5173', 'prod guard', 'CORS allow-list (comma separated) and post-OAuth redirect (raw string)'],
            ['FRONTEND_GOOGLE_CALLBACK_URL', 'none', 'throws if unset', 'Read into config, used nowhere: dead config from the Mongo-era flow'],
            ['FRONTEND_PASSWORD_RESET_URL, FRONTEND_EMAIL_VERIFICATION_URL', 'localhost 5173 paths', 'prod guard', 'Links in emails'],
            ['RESEND_API_KEY, METRICS_AUTH_TOKEN', 'unset', 'prod guard', 'CHANGE_ME until set out of band'],
            ['API_RATE_LIMIT_MAX, AUTH_RATE_LIMIT_MAX', '300, 5', 'optional', 'Per 15 minutes per IP'],
          ],
        },
        {
          type: 'p',
          text: `On the client the only variable is \`VITE_API_BASE_URL\`, inlined at build time. The frontend workflow reads it from SSM and passes it to the build, so changing the API URL requires a rebuild, and the same artefact cannot be promoted between environments. Terraform sets only PORT and NODE_ENV as plain environment values; the sixteen secrets are DATABASE_URL, REDIS_URL, the two JWT secrets and their expiries, the three Google values, FRONTEND_ORIGIN, FRONTEND_GOOGLE_CALLBACK_URL, COOKIE_DOMAIN, the two frontend email URLs, RESEND_API_KEY and METRICS_AUTH_TOKEN.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Three config traps to name before they are found',
          text: `First, terraform.tfvars.example sets node_env to "development" while the variable's own default is "production": copied unchanged, the container runs as development, skipping the production guard, dropping Secure on cookies, mounting Swagger and leaking error.message in 500s. Second, COOKIE_DOMAIN has two sources of truth (ALB name in Terraform, CloudFront domain in update-urls.sh), so deployed cookie behaviour is unverified. Third, FRONTEND_ORIGIN is parsed as a comma-separated list for CORS but the OAuth redirect uses the raw string, so two origins would produce a malformed redirect.`,
        },
      ],
    },
    {
      id: 'flows-identity',
      title: '7. Ten traced flows, part one: identity (F1 to F7)',
      blocks: [
        {
          type: 'p',
          text: `Each flow is traced client, network, middleware, controller, service, store and back. FE is the browser SPA, API an Express task, PG Postgres, RD Redis. Between them the ten flows show transactions, hashing, atomic Redis steps, tenancy, race guards, OAuth, single-use tokens, revocation, the deploy pipeline and the task lifecycle.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'F1: register then login. The transaction is the point of the first half; the dummy hash and the session-before-token order are the points of the second.',
          source: `FE  POST /api/auth/register {name,email,password}
API authLimiter (Redis; counts only responses >= 400, 5 per 15 min per IP)
API registerSchema.parse (trim, lowercase, password policy)
PG  BEGIN; select user by email
API bcrypt.hash (cost 10)  <- runs while the transaction is open
PG  insert users, accounts(EMAIL), workspaces("My Workspace", invite code),
    workspace_members(OWNER), update users.current_workspace_id; COMMIT
RD  store emailverify token (best effort, after commit)
API 201 {message, userId}

FE  POST /api/auth/login {email,password}
PG  select accounts(EMAIL,email) -> users by id
API bcrypt.compare  (against a dummy hash when no account exists)
PG  update users.last_login
RD  MULTI hset session..., expire, sadd index, expire
API sign access JWT (15m) and refresh JWT (7d), both {userId, sessionId}
RD  hset refreshTokenHash = sha256(refreshJWT)
API 200 {access_token, user} + Set-Cookie refresh_token (httpOnly)
FE  setAuth(token, user) in Zustand memory; navigate to the workspace`,
        },
        {
          type: 'p',
          text: `Why one transaction: a user without a workspace is a broken state, because the SPA would redirect to /workspace/null, and atomicity guarantees all five writes land or none do. Why login returns the same 401 and burns the same bcrypt cost for an unknown email: a 404 would turn the login endpoint into an email enumeration oracle, and a faster response would leak the same fact through timing. Why the session is created with an empty refresh hash first: the session id must exist before the token that carries it can be signed, so the hash is written second.`,
        },
        {
          type: 'list',
          items: [
            `**Check-then-insert race.** The email existence check is a plain select inside the transaction, not a lock. Two concurrent registrations can both pass it; the second insert then hits the unique email index and Postgres raises 23505, which is not an AppError, so the handler returns a generic 500. The invite-join service handles 23505; register does not.`,
            `**Connection held during hashing.** bcrypt runs after BEGIN, so a pooled connection idles for a CPU-bound hash. With a pool of 15 and the limiter in front it is acceptable, but hashing before the transaction is strictly better.`,
            `**Rate limit semantics.** register and login share one limiter that only counts failures (skipSuccessfulRequests), keyed by IP. Five failed attempts from one IP in 15 minutes lock both, which is a lockout risk behind a NAT or shared office address.`,
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the express-rate-limit docs say about the two options you rely on',
          text: `Per the express-rate-limit configuration reference, skipSuccessfulRequests defaults to false and, when true, requests with a status below 400 are not counted against the client (they are counted first and then uncounted, so many slow requests at once can still trip the limit). passOnStoreError defaults to false, which the docs call fail closed: if the store fails, the error goes to Express and all requests are blocked; true fails open. AstriX uses the default, so a Redis failure blocks requests. Source: https://express-rate-limit.mintlify.app/reference/configuration`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'F2: reload erases the in-memory access token; the SPA recovers from the httpOnly cookie. The single-flight queue stops five parallel 401s from becoming five rotations.',
          source: `FE  GET /api/user/current (no Authorization)     -> 401 "Token not found"
FE  interceptor: isRefreshing = true, request._retry = true
FE  POST /api/auth/refresh  (bare axios, withCredentials, cookie)
API refreshLimiter (30 per 15 min per IP)
API verifyJwtToken(refresh secret, HS256, audience user)
RD  HGETALL session:<id>                          exists and isValid = 1
RD  EVAL compare-and-rotate(hash(old), hash(new))
    rotated -> 200 {access_token} + new refresh cookie
               FE stores token, replays queued requests, retries original
    reused  -> RD DEL session, SREM index; 401 + clear cookie; FE -> /sign-in`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'backend/src/services/redis/session.service.ts:63-72, the atomic part. Redis runs a Lua script as one command, so no other client interleaves.',
          source: `if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'rotated'`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: five tabs of queries, one refresh',
          text: `The dashboard fires five queries at once after the access token expires, and all five return 401. With the single-flight interceptor, the first sets isRefreshing and calls refresh; the other four push themselves into failedQueue and wait. One refresh rotates the hash once (old hash A to new hash B), the response resolves all four waiters with the new token, and each replays. Server calls: 1 rotation. Without the queue: five refreshes carrying the same cookie. The first moves A to B and returns rotated. The next four present A, which no longer matches B: the first of them is reported as reused and deletes the session, and the rest then find no valid session. Result: one rotation and a forced logout, versus one rotation and no logout. The remaining hole is two separate browser tabs, which do not share the queue: both can send the same cookie, one wins and the other kills the session for both. A short overlap window for the previous hash would fix it.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'F3: create a task. Every protected write has this shape. Roughly five or six sequential Postgres queries and two Redis calls sit on the critical path.',
          source: `FE  OPTIONS .../task/project/:p/workspace/:w/create   -> 204 (cors answers before the limiter)
FE  POST ... Authorization: Bearer <JWT>, JSON body
RD  apiLimiter INCR ratelimit:api:<ip>
API authenticate: verify JWT
PG  select users where id           RD  HGETALL session:<id>
API createTaskSchema / projectIdSchema / workspaceIdSchema .parse
PG  select workspaces; select workspace_members JOIN roles
API roleGuard(role, CREATE_TASK)
PG  select projects where id        (reject if project.workspaceId != workspaceId)
PG  select workspace_members for assignee (only if assignedTo given)
PG  insert tasks returning
FE  invalidateQueries ["project-analytics", projectId], ["all-tasks", workspaceId]`,
        },
        {
          type: 'p',
          text: `Tenancy works because the URL carries the workspace id, so the guard answers one question: is the caller a member of the workspace in the URL. Then every query filters by that same id, and a child id is checked against it. A member of workspace A who passes a project id from workspace B gets "Project not found or does not belong to this workspace". That is the horizontal privilege escalation (IDOR) defence. On the client, the task table's query key is \`["all-tasks", workspaceId, pageSize, pageNumber, filters, projectId]\`, so invalidating the prefix ["all-tasks", workspaceId] refetches every cached page and filter combination. The list read uses a left join on users because an inner join would silently drop unassigned tasks, and a second count query for pagination. The keyword filter is parameterised (no SQL injection) but does not escape percent and underscore, and OFFSET pagination degrades linearly with depth; keyset pagination on (created_at, id) would not.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'F4: invite and join. The pre-check select is a convenience; the unique index on (user_id, workspace_id) is the invariant.',
          source: `Owner/admin SPA: GET /api/workspace/:id -> workspace {inviteCode, members}
  build link = origin + /invite/workspace/<code>/join   (shared out of band)
New user: open link (public route) -> GET /api/user/current
  not signed in -> Sign up / Sign in with ?returnUrl=<encoded invite path>
  signed in     -> POST /api/member/workspace/<code>/join
    PG select workspace by invite_code
    PG select membership (pre-check)
    PG select roles where name = MEMBER
    PG insert workspace_members   -- unique violation 23505 => friendly 400
  FE resetQueries userWorkspaces; navigate /workspace/<id>`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'client/src/lib/helper.ts:20-42 (shortened). returnUrl is attacker-controlled, so only a same-origin relative path is accepted.',
          source: `const SAFE_RELATIVE_PATH = /^\\/(?!\\/)/;

export const getSafeReturnUrl = (returnUrl: string | null): string | null => {
  if (!returnUrl) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(returnUrl);
  } catch {
    return null;
  }

  // "/\\evil.com" is normalised to "//evil.com" by some browsers.
  if (!SAFE_RELATIVE_PATH.test(decoded) || decoded.startsWith("/\\\\")) {
    return null;
  }
  return decoded;
};`,
        },
        {
          type: 'p',
          text: `Properties and gaps of the invite: the code is 128 random bits and globally unique; join requires authentication; joiners always become MEMBER; OWNER and ADMIN can replace the code. But codes never expire, GET /workspace/:id returns the invite code to every member, and ADD_MEMBER is defined and used by the UI to hide the invite panel while no API route enforces it. The UI hides it; the API does not. Also, sign-up ignores returnUrl, so invite-then-register loses the destination.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'F5: Google sign-in by hand (no Passport). State binds the callback to the browser that started it.',
          source: `B   top-level GET /api/auth/google
API oauthLimiter (20 per 15 min); state = 32 random bytes hex
API Set-Cookie google_oauth_state (httpOnly, lax, 10 min) + 302 to Google
B   -> Google authorize (client_id, redirect_uri, scope, state)
G   302 -> GOOGLE_CALLBACK_URL?code=..&state=..
B   GET /api/auth/google/callback  (state cookie sent: top-level GET)
API cookie state must equal query state; clear cookie
API POST /token (code, client_secret); GET /v1/userinfo (Bearer)
PG  tx: find by (GOOGLE, sub) | link by verified email | create user + workspace
RD  create session, hash refresh token
API Set-Cookie refresh_token + 302 to FRONTEND_ORIGIN/workspace/<id>`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/auth.service.ts:224-251 (shortened). The linking policy that blocks account pre-hijacking.',
          source: `let user = email ? (await tx.select().from(users).where(eq(users.email, email)))[0] : undefined;

if (user) {
  // Without the IdP confirming it verified this email, we can't tell "the same
  // person" from "someone registered using someone else's email": refuse.
  if (!emailVerified) {
    throw new UnauthorizedException("This email is already registered. Log in with your password, or verify this email with your provider first.");
  }

  // The IdP has now proved who owns the address, so an unverified earlier
  // registrant's password and sessions must not survive the link.
  if (!user.isEmailVerified) {
    const [reclaimed] = await tx.update(users)
      .set({ passwordHash: null, isEmailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, user.id)).returning();
    user = reclaimed;
    reclaimedUnverifiedAccount = true;
  }
}`,
        },
        {
          type: 'p',
          text: `Security notes tied to the code. The state cookie is SameSite=Lax, which is sent on the top-level GET navigation back from Google, so that step works cross-site; a Strict cookie would be dropped. The state comparison uses plain inequality, not a constant-time compare. PKCE is not used: the server holds a client secret (a confidential client), so PKCE is defence in depth, not mandatory. The scope is "profile email", not openid, and the id_token is never validated; the server calls the userinfo endpoint with the access token instead, using sub as the stable provider id and email_verified as the flag. A failed exchange is collapsed to a generic unauthorised error.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What browsers do with SameSite=Lax, from MDN',
          text: `MDN's Set-Cookie reference says a Lax cookie is sent on a cross-site request only if the request is a top-level navigation (the address bar URL changes) and uses a safe method. It excludes fetch() requests and subresource requests. The page defines a cross-site request relative to the site that set the cookie, scheme included, and by the standard a site is the scheme plus the registrable domain, so changing only the port does not make a request cross-site. That is why the refresh flow works with the SPA on localhost 5173 and the API on localhost 8000, but should be expected to fail with the SPA on cloudfront.net and the API on an ALB hostname. Source: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie. The source guide marks this as unverified in the deployed environment, and so should you.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/redis/token.service.ts (shortened). Hash at rest, one live token per user, GETDEL to consume (F6).',
          source: `export const storeToken = async (namespace: TokenNamespace, tokenHash: string, userId: string, ttlSeconds: number) => {
  // Each user has one live token per namespace: issuing a new one revokes the
  // previous, so an older reset link sitting in a mailbox stops working.
  const previousHash = await redis.set(namespace + ":user:" + userId, tokenHash, "EX", ttlSeconds, "GET");
  const pipeline = redis.multi();
  if (previousHash && previousHash !== tokenHash) {
    pipeline.del(namespace + ":" + previousHash);
  }
  await pipeline.set(namespace + ":" + tokenHash, userId, "EX", ttlSeconds).exec();
};

// GETDEL: atomic fetch-and-delete, the Redis-native way to say "single use".
export const consumeToken = async (namespace: TokenNamespace, tokenHash: string) => {
  return redis.getdel(namespace + ":" + tokenHash);
};`,
        },
        {
          type: 'p',
          text: `F6, password reset. The forgot endpoint is limited to five per 15 minutes and always returns the same generic message. If the user exists: 32 random bytes, only its SHA-256 stored in Redis, the raw token only in the emailed link. Reset consumes the token with GETDEL, updates the password hash and invalidates every session of the user. Weak spots: the unknown-email branch returns immediately while the known-email branch awaits Redis and the Resend call, so the identical body is distinguishable by latency; the token is burned before the database write, so a failed update costs the user a re-request; email failures are swallowed with a log line, so the API can say a link was sent when it was not; and a Google-only user gets a reset email but has no EMAIL account row, so password login would still fail.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the Redis docs guarantee for GETDEL and Lua',
          text: `The Redis command reference lists GETDEL since 6.2.0, O(1), returning the string value and deleting the key, nil if absent or not a string. The scripting introduction says Redis guarantees a script's atomic execution: while a script runs, all server activity is blocked, so its effects have either not yet happened or already happened. It also notes eval scripts are part of the client application and are not persisted, so they may need reloading after a restart or fail-over; ioredis handles that for EVALSHA-style use. Sources: https://redis.io/docs/latest/commands/getdel/ and https://redis.io/docs/latest/develop/programmability/eval-intro/.`,
        },
        {
          type: 'table',
          caption: 'F7: every path that ends a session works because the JWT alone is not enough; the Redis session must exist.',
          head: ['Action', 'What runs', 'Effect on a stolen access token'],
          rows: [
            ['Logout this device', 'verify refresh JWT, invalidate that session', 'Dead on the next request (session not found)'],
            ['Logout everywhere', 'list the user session set, DEL each hash and SREM', 'All dead'],
            ['Revoke one device', 'DELETE /auth/sessions/:id; 404 if it is not yours (no existence leak)', 'That one dead'],
            ['Change password', 'verify current password, update hash, invalidate all sessions except the current one', 'All others dead, current device stays signed in'],
            ['Reset password', 'GETDEL token, update hash, invalidate all', 'All dead'],
            ['Delete account', 'password re-check, transaction delete, invalidate all', 'All dead'],
          ],
        },
        {
          type: 'p',
          text: `The trade-off is the classic one for stateless tokens: a pure JWT cannot be revoked before expiry. AstriX keeps the JWT for signature and claims and adds a server-side allow-list checked on every request, so you gain revocation and lose statelessness. Every authenticated request therefore costs one Postgres select on users and one Redis HGETALL on the session, on top of whatever the handler does. That is the price of instant revocation and the first place to look at 100 times load. On the client, logout calls the endpoint and then, regardless of the outcome, clears the whole TanStack Query cache and the auth store, so the next user on a shared browser cannot see the previous user's cached workspace data.`,
        },
      ],
    },
    {
      id: 'flows-delivery',
      title: '8. Ten traced flows, part two: delivery and runtime (F8 to F10)',
      blocks: [
        {
          type: 'code',
          lang: 'text',
          caption: 'F8: backend deploy on a merge to main (changes under backend/**). Order is the safety property.',
          source: `1. verify job:   npm ci, lint, build, test:coverage (90/85/90/90)
2. deploy job:   waits on GitHub Environment "production" (approval only if reviewers configured)
3. AWS:          configure-aws-credentials with role-to-assume (OIDC, no static keys)
4. ECR:          docker build + push :<git sha>
5. ECR scan:     poll describe-image-scan-findings (30 x 10 s); fail if not COMPLETE or CRITICAL > 0
6. ECR:          tag + push :latest   (only now)
7. Migrations:   one-off Fargate task, service task definition, command node dist/db/migrate.js,
                 wait for stop, exit code must be 0
8. ECS:          update-service --force-new-deployment; new tasks start, ALB health, old drain
9. Safety net:   deployment circuit breaker may roll back; CI waits services-stable`,
        },
        {
          type: 'p',
          text: `Why the SHA tag then latest: the task definition runs image tag latest (with ignore_changes on container definitions), and autoscaling can launch tasks from whatever latest is at any instant, so latest must never point at an unscanned image. ECR tags are still mutable because the immutability rail is gated on environment equals prod, and the only environment is dev. Why migrations are a one-off task and not part of container start: with two to four tasks, boot-time migrations race each other, while one task before the rollout is serialised, uses the same IAM, secrets and VPC and its exit code gates the deploy. The constraint is expand and contract, because old tasks keep serving while the migration runs. Migration 0003 only adds indexes, so it complies.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the ECS circuit breaker really does, per the AWS docs',
          text: `The AWS Developer Guide says that when the breaker decides a rolling deployment failed, it rolls back to the most recent deployment in COMPLETED state. It counts tasks that fail to reach RUNNING and, once some are running, tasks that fail ELB, Cloud Map or container health checks. By default only consecutive failures count (resetOnHealthyTask is true), and the default threshold is BOUNDED_PERCENT with value 50 of desired count, clamped to at least 3 and at most 200. The breaker applies only to services using the rolling update controller. Source: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html. The Terraform here sets enable and rollback; whether the threshold is overridden is not stated, so confirm it before quoting a number.`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the rollout arithmetic and the breaker threshold',
          text: `Service at desired count 2, minimum healthy 100 percent, maximum 200 percent. ECS may run up to 4 tasks (2 x 200 percent) and must never drop below 2 healthy (2 x 100 percent). So it starts 2 new tasks while the 2 old ones keep serving, waits until the new ones are healthy, then stops the old ones: zero downtime, briefly double the tasks. Time to healthy: the ALB needs 2 consecutive successes at a 30 second interval, so about 2 x 30 = 60 seconds minimum after the task passes its own start period. Threshold with the AWS defaults: 50 percent of 2 = 1, clamped up to the minimum of 3. So a deployment whose new tasks keep failing is stopped after 3 failures. If a placeholder CHANGE_ME secret slips through, each new task exits at boot, counts as a failure to reach RUNNING, and the breaker, not a person, stops the deploy at the third failure.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The rollback workflow probably does not roll back',
          text: `rollback.yml registers a new task definition revision whose image is pinned to a commit SHA, then calls update-service with --force-new-deployment but without --task-definition and without capturing the new revision ARN. A forced deployment with no other change redeploys the service's current revision. I read this in the workflow and have not run it, so the honest wording is "I expect it does not switch images; I would test it in a drill". The fix is to capture the ARN and pass it to update-service, or re-push the previous SHA as latest. Related findings from PLAN.md: one IAM role shared by plan, apply, deploy and rollback; the production environment's required reviewers cannot be verified from the repo.`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: '.github/workflows/deploy-frontend.yml:105-118 (F9). Hashed assets first and never deleted, html last with no-cache, so open tabs keep working and the flip is atomic.',
          source: `- name: Sync to S3
  working-directory: client
  run: |
    aws s3 sync dist/assets s3://$S3_BUCKET/assets \\
      --cache-control "public, max-age=31536000, immutable"
    aws s3 sync dist/ s3://$S3_BUCKET/ \\
      --exclude "assets/*" --exclude "*.html" \\
      --cache-control "public, max-age=3600"
    aws s3 sync dist/ s3://$S3_BUCKET/ \\
      --exclude "*" --include "*.html" \\
      --cache-control "no-cache"`,
        },
        {
          type: 'p',
          text: `F9 in words: verify (lint and test), assume the role, find the CloudFront distribution by bucket, read VITE_API_BASE_URL from SSM, build, run the three syncs above, then invalidate /*. Vite emits content-hashed filenames, so assets can be cached for a year. CloudFront's SPA routing is a viewer-request function that rewrites URIs without a dot to /index.html, plus 403 and 404 from S3 mapped to /index.html with a 200.`,
        },
        {
          type: 'p',
          text: `F10, the task lifecycle. ECS pulls the image, injects the sixteen SSM secrets and runs node as the non-root user. The process runs the production config guard (exit 1 on a problem), then \`SELECT 1\` against Postgres (exit 1 on failure) before it binds the port. Redis is deliberately not a boot gate: ioredis retries with maxRetriesPerRequest 3 and its error listener only logs. After the ALB sees two healthy checks, CPU and memory target tracking scale between one and four tasks. On deploy or scale-in the ALB deregisters the target (30 second delay), ECS sends SIGTERM, and the handler stops accepting connections, drains, closes the pool and Redis and exits 0, with a 10 second timer that force-exits 1 if draining hangs. server.close stops new connections but keeps idle keep-alive sockets until they close, so a lingering client can hold shutdown up to the timer; ten seconds fits inside ECS's default 30 second stop timeout and the 30 second deregistration delay.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/app.ts:162-182 (shortened). A deep health check: honest, but it couples every task to both stores.',
          source: `app.get("/health", async (req, res) => {
  const [pgOk, redisOk] = await Promise.all([
    db.execute(sql\`SELECT 1\`).then(() => true).catch(() => false),
    redis.ping().then(() => true).catch(() => false),
  ]);
  const healthy = pgOk && redisOk;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? "OK" : "DEGRADED",
    postgres: pgOk ? "connected" : "disconnected",
    redis: redisOk ? "connected" : "disconnected",
  });
});`,
        },
        {
          type: 'p',
          text: `The trade-off: a Redis or Postgres blip makes every task report unhealthy at once, the ALB has no healthy targets and returns 503, and the container health check can start replacing tasks that were not themselves broken, turning a dependency blip into task churn. The refinement is to separate liveness (the process is up) from readiness (dependencies reachable). Alarms exist for ECS CPU and memory above 80 percent, no running tasks, ALB target 5xx and unhealthy hosts, all to one SNS topic whose email subscription must be confirmed by clicking the AWS email. The /metrics endpoint exists but nothing scrapes it, and its bearer comparison is a plain string compare, not constant time.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'OIDC from GitHub to AWS: what it replaces',
          text: `GitHub's documentation on OpenID Connect hardening describes the benefit as not storing cloud credentials in GitHub: you configure trust on the cloud provider and each workflow requests credentials at run time, getting a short-lived access token valid for a single job, with access control managed in the cloud provider's own tools and no manual rotation. Every AstriX workflow uses role-to-assume. The residual risks named in PLAN.md are a single shared role and unpinned third-party actions. Source: https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect`,
        },
      ],
    },
    {
      id: 'story',
      title: '9. How the project got here: phases, decisions and the failures you can tell',
      blocks: [
        {
          type: 'p',
          text: `Build the story as phases, each with a decision and a lesson. Dates come from the git log; the repository's main history was reset on 2026-09-16 to a single "chore: reset main history" commit followed by a dated replay, so early dates are the replayed chronology and you should not present them as a real calendar of effort.`,
        },
        {
          type: 'list',
          ordered: true,
          items: [
            `**Product skeleton.** Express, TypeScript and MongoDB with Mongoose, JWT auth, workspaces, projects and tasks, a React SPA. The README still describes this stage.`,
            `**Learning-driven docs and hardening.** A large docs curriculum (backend, frontend, infra, testing) and PLAN.md, an independently audited and ranked list of production-readiness findings. The project doubled as a deliberate study vehicle.`,
            `**MongoDB to Postgres and Redis (commit 3e75712, 2026-09-18).** Phases 0 to 6 in backend/migrations: Docker Compose, schema design with hand-verified DDL, the Drizzle service port, Redis for sessions, tokens and rate limiting, a Testcontainers test strategy, then cutover. The stated goal was a scalable, properly indexed data layer, not an architecture change: it stayed Express with the same routes, controllers and services shape.`,
            `**Production hardening sprint (2026-11-18).** Infra wired for DATABASE_URL and REDIS_URL instead of MONGO_URI; tokens kept out of logs and x-request-id no longer trusted; refuse to boot with incomplete production config; unique constraints restored (with 128-bit invite codes); deploys gated on tests with scan before latest and migrations as a task; dependency vulnerability patches (backend 22 to 3 moderate, client 18 to 0 in production dependencies); client and server contract alignment pinned by end-to-end tests.`,
            `**Now.** A branch named fix/production-readiness, with open items tracked in PLAN.md: a self-signed ALB cert, a single environment, a shared CI role and more.`,
          ],
        },
        {
          type: 'p',
          text: `Four failures you can tell as stories, all real, plus one that is open. **Lost unique constraints**: the hand port omitted UNIQUE on invite code, task code and (provider, provider_id); a comment in schema.ts records that roles.name uniqueness was caught only because the seed script's onConflictDoNothing needed a real constraint; fixed by migration 0003, and CI now fails on schema and migration drift. Lesson: diff constraints, not just columns. **My logs were a credential store**: pino-http's default serializers wrote Authorization and Cookie headers to CloudWatch, and the email fallback logged live reset URLs; fixed with redact paths and a logger that records only the message type. **A silent default pointed production at localhost**: fixed with the boot guard and CHANGE_ME placeholders. **A deploy could ship untested, unscanned code and point latest at it**: fixed by gating deploys on their own verify job and promoting latest only after the scan. **The cookie and site model** is still open: design the domain topology before choosing SameSite.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Do not state Drizzle migration atomicity from memory: read the installed code',
          text: `The source guide leaves it unverified whether a failed Drizzle migration rolls back. The installed drizzle-orm pg-core dialect (backend/node_modules/drizzle-orm/pg-core/dialect.js, around line 60) wraps the whole batch in session.transaction: for each pending migration it executes its statements and inserts the migration hash row inside that single transaction. So a failure rolls the batch back, and the migration task's non-zero exit blocks the deploy, leaving the service on old code against the old schema. This holds for the installed version; if you upgrade, re-check, and note that statements Postgres cannot run in a transaction (for example CREATE INDEX CONCURRENTLY) would not fit this runner. There are no down migrations: you roll forward.`,
        },
      ],
    },
    {
      id: 'glossary-answers',
      title: '10. Glossary, and the project-level answers you will give',
      blocks: [
        {
          type: 'table',
          caption: 'Glossary: what each term means in this repo.',
          head: ['Term', 'Meaning in AstriX'],
          rows: [
            ['Workspace, member', 'Tenant boundary; a workspace_members row is user plus workspace plus role'],
            ['roleGuard', 'Throws 403 unless the role\'s static permission list contains every required permission'],
            ['Session', 'Redis hash session:<uuid>; the anchor for both JWTs'],
            ['Rotation, reuse detection', 'Each refresh replaces the token; presenting an already replaced one kills the session'],
            ['Compare-and-rotate', 'The Lua script that checks and sets the refresh-token hash atomically'],
            ['Task code', '"task-" plus 12 hex characters, unique, generated by the application'],
            ['currentWorkspaceId', 'The workspace the user last used; drives the post-login redirect and becomes NULL if that workspace is deleted'],
            ['BASE_PATH', 'The /api mount prefix'],
            ['OAC', 'CloudFront Origin Access Control: lets CloudFront read a private S3 bucket'],
            ['Circuit breaker (ECS)', 'Automatic rollback of a deployment whose tasks keep failing'],
            ['Testcontainers', 'Starts real Docker Postgres and Redis for tests'],
            ['CHANGE_ME', 'Placeholder Terraform writes into secret parameters so real values stay out of state; the boot guard treats it as unset'],
          ],
        },
        {
          type: 'p',
          text: `What follows are the project-level answers, written the way you would say them, then the one-line follow-up you should have ready. **Why you built it and what you owned.** It is a Jira-style manager built end to end as one engineer, small enough to hold in my head but real enough to hit multi-tenant authorization, session security, a relational model and a deploy pipeline I would trust. I owned all of it: schema, API, auth design, frontend, Terraform, pipelines and tests. Review went through a fresh-context review and the PLAN.md audit rather than a teammate, and CODEOWNERS has one owner for the whole repo, which is a bus-factor and review-quality risk. Replace this with what is true for you [confirm: how you reviewed, who else touched it].`,
        },
        {
          type: 'p',
          text: `**Is it in production.** It is deployed to AWS in a single environment named dev, which is the only one and so de facto production. I make no claim about users or traffic. The k6 results in the load-test README flipped between about 2.1 to 2.7 seconds and 55 to 101 milliseconds at p95 with no code change, which says a single-machine run is dominated by noise, so I have a tool and a method but no capacity number. Before real users it needs a real domain and ACM certificate, a second environment, verified approval gates and the cookie question resolved.`,
        },
        {
          type: 'p',
          text: `**Hardest problem.** Making sessions both revocable and safe against token theft without a mess. The JWT carries a session id, the session is a Redis hash, the middleware checks it on every request, only the SHA-256 of the refresh token is stored, and rotation is a Lua compare-and-swap so concurrent refreshes cannot both succeed. Reuse invalidates the whole session. On the client, the interceptor is single-flight so five parallel 401s trigger one refresh. The failure case of my own design is two browser tabs refreshing at once, which kills the session for both; I would add a short overlap window.`,
        },
        {
          type: 'p',
          text: `**Authorization and tenant isolation.** The workspace id is in the URL, the controller checks membership of that workspace, the role guard checks the permission against a static map, and the service queries filter by the same workspace id, with child ids checked against it. It falls short because the checks are a per-controller convention: ADD_MEMBER is defined but enforced by no route, and the invite code is returned to every member. The fix is a requirePermission middleware factory plus a test that enumerates routes and asserts each declares one. Postgres row-level security would add defence in depth against a missed WHERE, at the cost of pooled-connection complexity.`,
        },
        {
          type: 'p',
          text: `**Failure and degradation.** At boot I fail fast on bad config and an unreachable Postgres. At runtime /health really checks both stores. On SIGTERM I drain and close, and deploys have a circuit breaker. Errors flow through one handler that hides detail in production, though the gate is NODE_ENV equal to production, so a value like staging would leak details; an allow-list is safer. Where I am weak is the deep health check coupling task health to both stores.`,
        },
        {
          type: 'p',
          text: `**Rate limiting.** createRateLimiter wraps express-rate-limit with a Redis store and a prefix per limiter, so counters are shared by all tasks and survive restarts: a global api limiter of 300 per 15 minutes per IP skipping /health, login and register sharing a limiter of 5 that counts only failures, refresh 30, OAuth 20, reset and verification 5, change password 10, delete account 5. The key is the client IP, which depends on trust proxy being 1 so Express reads the ALB's forwarded address; if it were false, every request would share the ALB's address, and if it were too high a client could spoof X-Forwarded-For. The window is fixed, not sliding, and with the default a Redis failure blocks requests. /health skips the limiter because health checks fire far more often than clients.`,
        },
        {
          type: 'p',
          text: `**Secrets.** They never live in code or images. Terraform creates SSM SecureString parameters encrypted with a customer-managed KMS key and the task definition references them, so the ECS agent injects them at start under the execution role. For secrets whose real value should not be in Terraform state, the parameter is created as CHANGE_ME with ignore_changes, and the boot guard refuses to start until a human sets it. CI uses OIDC. Gaps: I do not use automatic rotation, so rotating a JWT secret invalidates every token (a key id and two accepted secrets would fix it), and PLAN.md records a leaked ALB private key and real account ids in committed policy files.`,
        },
        {
          type: 'p',
          text: `**Observability.** Structured pino JSON with a validated correlation id goes to CloudWatch; prom-client exposes default process metrics, a request-duration histogram labelled by method, route pattern and status, an in-flight gauge and Postgres pool gauges at /metrics. Labelling by the matched route pattern keeps cardinality bounded; unmatched paths fall back to the raw path, which can still create a series per scanned URL. Missing: nothing scrapes /metrics, there is no tracing or dashboards, and every error logs at error severity including routine 4xx. First alerts I would add: p95 latency and error rate per route, and pool waiting count above zero for a sustained period.`,
        },
        {
          type: 'p',
          text: `**Fargate and not EC2, EKS or Lambda.** One container service with predictable traffic and a long-lived connection pool. Fargate removes host patching and gives per-task isolation and simple autoscaling on CPU and memory behind an ALB. EKS is overhead for one service; Lambda would fight a persistent pg pool and add cold starts. The cost is higher per-vCPU pricing than packed EC2 and a NAT gateway bill, and autoscaling reacts to CPU and memory only, not request count or latency. VPC endpoints would reduce NAT cost; the security module has a toggle that is off by default.`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: pool arithmetic and the lockout window',
          text: `Connections: autoscaling goes to 4 tasks and each task's pg pool allows up to 15, so the worst case is 4 x 15 = 60 connections against an external Postgres whose max_connections you do not control. The migration task adds its own. If that limit is, say, 100, you have headroom; if it is 50, a full scale-out starves itself, which is when PgBouncer or smaller pools make sense. Lockout: the auth limiter allows 5 failed attempts per 15 minutes per IP, counted over a fixed window. A group of 10 people behind one office NAT who each mistype a password once and retry once can reach 5 failures in the first minute, and then every register and login from that IP fails with 429 until the window ends, up to 15 minutes. The fix is to key on IP plus email for login, not to raise the limit blindly.`,
        },
      ],
    },
    {
      id: 'weak-spots',
      title: '11. Weak spots, ranked, and the cheapest fix for each',
      blocks: [
        {
          type: 'p',
          text: `This list is evidence-based and ranked by how likely an interviewer is to find the item. Each is a bounded fix, not a rewrite. Learn the first six well; the rest are the answers to "what else".`,
        },
        {
          type: 'table',
          head: ['#', 'Weak spot', 'Evidence', 'Improvement'],
          rows: [
            ['1', 'Cross-site refresh cookie: SPA on CloudFront, API on ALB, SameSite=Lax, conflicting COOKIE_DOMAIN sources', 'app.config.ts:73; infra main.tf:97 versus update-urls.sh:134', 'Shared registrable domain, one source of truth for the cookie domain, verify in a browser'],
            ['2', 'Redis is a hard dependency of every request; limiters fail closed; deep /health couples task health to both stores', 'app.ts health block; rate-limiter.ts', 'passOnStoreError, split liveness and readiness, managed replicated Redis'],
            ['3', 'Rollback workflow likely does not switch images', 'rollback.yml has no --task-definition', 'Pass the new revision ARN; rehearse'],
            ['4', 'The single environment is production; prod-only rails are dead code; mutable ECR tags', 'PLAN.md P0 #3; ecr/main.tf', 'Second environment; immutable tags'],
            ['5', 'Self-signed ALB cert, leaked key in history, real ids in committed policy files', 'PLAN.md P0 #1-2', 'Real domain and ACM; rotate; purge or rotate'],
            ['6', 'Authorization is per-controller convention; ADD_MEMBER unenforced; invite code readable by any member', 'workspace.controller.ts; role-permission.ts', 'Route-level permission middleware and a route enumeration test'],
            ['7', 'Per-request overhead: user query, session read, two role queries', 'auth.service.ts:519-549; member.service.ts:8-25', 'One query for the role; short-TTL cache using the unused cacheAside'],
            ['8', 'Register check-then-insert race returns 500; hash computed inside the transaction', 'auth.service.ts:98-105', 'Catch 23505; hash before BEGIN'],
            ['9', 'Forgot-password timing side channel; inline email send; swallowed failures', 'auth.service.ts:384-404; email.provider.ts', 'Queue the email, constant-time response'],
            ['10', 'Reuse detection has no grace window (two tabs)', 'session.service.ts rotation script', 'Short overlap window for the previous hash'],
            ['11', 'Session TTL and cookie maxAge hard-coded to 7 days', 'session.service.ts:4; auth.controller.ts:41', 'Derive both from config'],
            ['12', 'Dead and stale config and docs (FRONTEND_GOOGLE_CALLBACK_URL, Mongo wording, tfvars example with node_env development)', 'sections 3 and 6 of this guide', 'Delete or update in the same change'],
            ['13', 'NODE_ENV not equal to production gates Swagger and error detail by string exclusion', 'app.ts; errorHandles.middleware.ts', 'Validate against an allow-list'],
            ['14', 'Unescaped ILIKE wildcards, OFFSET pagination, no length caps', 'task.service.ts:163-168', 'Escape, keyset pagination, max() in Zod'],
            ['15', 'No browser end-to-end tests, no frontend coverage gate, no Terraform tests', 'docs/ROADMAP.md', 'Playwright smoke path, vitest thresholds'],
            ['16', 'CI supply chain: shared IAM role, unpinned third-party actions, possibly inert secret scan', 'PLAN.md CI/CD section', 'Split roles, pin SHAs, verify the scanner license'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'The one-liners to memorise',
          text: `Short JWT plus Redis session: stateless verification, stateful revocation. The refresh token hash lives on the session and a Lua compare-and-swap rotates it; a mismatch means reuse. Every tenant query is scoped by the workspace id the caller was authorised for. Fail fast at boot, fail honest at /health, drain on SIGTERM. Scan the SHA tag, then promote latest; migrate in a one-off task, then roll. Postgres for relations and invariants, Redis for expiry, atomics and shared counters. Open items are written down in PLAN.md and the biggest is the cross-site cookie topology.`,
        },
        {
          type: 'list',
          items: [
            `**If you only remember five things:** the system is a layered monolith with Postgres for invariants and Redis for expiry and atomics, and you can justify it with the registration transaction.`,
            `Auth is a 15 minute JWT plus a Redis session, with single-use refresh rotation done atomically in Lua; its failure case is two tabs.`,
            `Tenancy is the workspace id from the URL, checked for membership and then applied to every query; the gaps are per-controller enforcement and ADD_MEMBER.`,
            `Delivery gates on tests, scans the SHA tag before moving latest, migrates in a one-off task and relies on a circuit breaker; the rollback workflow is unverified.`,
            `Say what you have not observed as an expectation: one environment, a self-signed cert and the cross-site cookie are all written down in PLAN.md.`,
          ],
        },
      ],
    },
  ],
  sources: [
    { title: 'AstriX interview guide, 00 Overview and project story', note: 'The primary source (docs/interview-guide/00-overview-and-project-story.md in the AstriX repository, read-only). Every path:line reference in this guide comes from it and was spot-checked against the repository at HEAD 80a5545.' },
    { title: 'AstriX repository code', note: 'Spot-checked directly: session.service.ts (Lua script), production-config.ts, roleGuard.ts, member.service.ts, axios-client.ts, helper.ts, token.service.ts, get-env.ts, role-permission.ts, rollback.yml, and the installed drizzle-orm pg-core dialect (migration transaction).' },
    { title: 'Redis: GETDEL command', url: 'https://redis.io/docs/latest/commands/getdel/', note: 'Opened: GETDEL returns the string value and deletes the key, since 6.2.0, O(1); nil if the key is absent or not a string.' },
    { title: 'Redis: Scripting with Lua', url: 'https://redis.io/docs/latest/develop/programmability/eval-intro/', note: 'Opened: Redis guarantees a script\'s atomic execution, all server activity is blocked while it runs, and eval scripts are not persisted.' },
    { title: 'MDN: Set-Cookie header (SameSite)', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie', note: 'Opened: when Lax cookies are sent cross-site (top-level navigation with a safe method only), and that fetch and subresource requests are excluded.' },
    { title: 'Amazon ECS: deployment circuit breaker', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html', note: 'Opened: rollback to the most recent COMPLETED deployment, two-stage failure counting, resetOnHealthyTask default, BOUNDED_PERCENT default 50 with a minimum of 3.' },
    { title: 'express-rate-limit configuration reference', url: 'https://express-rate-limit.mintlify.app/reference/configuration', note: 'Opened: passOnStoreError defaults to false (fail closed); skipSuccessfulRequests counts then uncounts requests below status 400.' },
    { title: 'GitHub Docs: security hardening with OpenID Connect', url: 'https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect', note: 'Opened: OIDC removes stored cloud credentials, gives short-lived tokens valid for a single job and finer-grained access control.' },
  ],
}
