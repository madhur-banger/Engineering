import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'astrix-overview',
  number: 48,
  title: 'AstriX 0: Project story, architecture and flows',
  tier: 'Projects',
  emoji: '⭐',
  blurb: 'Pitches, feature inventory, stack rationale, data model, environments, ten traced request flows, and the project-level questions.',
  chains: [
    {
      id: 'aov-pitch-30',
      title: 'The 30-second pitch',
      level: 'warmup',
      setup: 'The interviewer opens with the most common question in the whole loop. You have half a minute and four things to land: what it is, the stack, the interesting part, and the proof it is real.',
      steps: [
        {
          id: 'aov-pitch-30-1',
          kind: 'open',
          interviewer: 'Tell me about a project you built, in about thirty seconds.',
          modelAnswer: `AstriX is a Jira-style workspace, project and task manager that I built full stack. It is a React single-page app talking to an Express and TypeScript API, with Postgres through Drizzle for the data and Redis for sessions, one-time tokens and rate limiting.\n\nThe part I would point at is auth: a short-lived JWT plus a rotating refresh token in an httpOnly cookie, with server-side sessions so logout really revokes. It is deployed on AWS with Terraform: S3 and CloudFront for the app, an ALB and ECS Fargate for the API, and GitHub Actions with OIDC for CI/CD.\n\nAnd part-way through I migrated the whole data layer from MongoDB to Postgres and Redis, which is where I learned the most.`,
          keyPoints: [
            'What: workspaces, projects, tasks and roles',
            'Stack: React, Express, Postgres, Redis',
            'The interesting part: the auth design with revocable sessions',
            'Proof it is real: AWS, Terraform, CI/CD and a real data-layer migration',
            'Stop after about thirty seconds; the longer pitches are supersets of this one',
          ],
        },
        {
          id: 'aov-pitch-30-2',
          kind: 'oneword',
          bridge: 'Fine. You said Redis does three jobs. Let me check you know which store owns what.',
          interviewer: 'Sessions, single-use reset tokens and rate-limit counters all live in one store besides Postgres. Which one?',
          accepted: ['redis'],
          explanation: 'Redis holds the data that expires on its own or needs an atomic step: session hashes with a 7 day TTL, reset and verification tokens consumed with GETDEL, and shared rate-limit counters. Postgres keeps the durable relational data.',
        },
        {
          id: 'aov-pitch-30-3',
          kind: 'mcq',
          bridge: 'Good. Now a trap about what you are allowed to claim.',
          interviewer: 'Which sentence would you be unable to defend if you added it to that thirty-second pitch?',
          options: [
            { text: 'It is deployed to AWS and described in Terraform.', why: 'This is defensible: the infra directory has modules for the VPC, ALB, ECS, ECR, CloudFront and S3, SSM and KMS, and workflows deploy with OIDC.' },
            { text: 'It serves real customers at scale.', why: 'Correct. The source states no users, traffic, uptime or scale, and even the k6 README says not to quote its numbers as a capacity claim.' },
            { text: 'I migrated the data layer from MongoDB to Postgres and Redis.', why: 'This is documented: a phased migration plan, Drizzle schema, testcontainers tests and a repair migration for the constraints the port lost.' },
            { text: 'Refresh tokens rotate and are single use.', why: 'This is in the code: a Lua compare-and-swap in Redis rotates the stored hash and a mismatch kills the session.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-pitch-30-4',
          kind: 'open',
          bridge: 'So is it in production or not?',
          interviewer: 'You said deployed on AWS. Is it in production? Who uses it?',
          modelAnswer: `It is deployed to AWS in one environment that is literally named dev, and because it is the only one it is de facto production. I would not claim real users or traffic, because I do not have any to point at.\n\nI do have a k6 load suite, but its own README says the numbers flipped between seconds and tens of milliseconds with no code change, so a single-machine run is noise. I treat it as a tool and a method, not a capacity number.\n\nWhat I would want before real users is a real domain with a proper certificate, because the ALB cert is self-signed today, a second environment, and a check of the cross-site refresh-cookie behaviour I have only reasoned about. I track those in PLAN.md.`,
          keyPoints: [
            'One environment named dev, which de facto is production',
            'No claim of users, traffic, uptime or scale',
            'Load-test numbers are not a capacity claim',
            'Names what is missing: real domain and cert, second environment, cookie verification',
          ],
        },
      ],
      takeaway: 'Thirty seconds is what, stack, the auth design and proof it is real. Never add a claim about users or scale that the source does not make.',
    },
    {
      id: 'aov-pitch-2min',
      title: 'The 2-minute pitch and the claims inside it',
      level: 'core',
      setup: 'The interviewer wants the product, the architecture and the delivery in two minutes, then pulls on individual sentences of your pitch to see whether each one is backed by code.',
      steps: [
        {
          id: 'aov-pitch-2min-1',
          kind: 'open',
          interviewer: 'Give me the two-minute version: what it does and how it is built.',
          modelAnswer: `AstriX is a multi-tenant project manager. A user signs up, automatically gets a workspace, creates projects in it and tasks in projects. Other people join through an invite link, and what they can do depends on a role in that workspace: owner, admin or member, each mapped to a static permission list.\n\nThe backend is a layered Express app in TypeScript: routes, then controllers that validate with Zod, then services that talk to Postgres through Drizzle. Every protected route goes through an authenticate middleware that checks the JWT, then the user in Postgres and the session in Redis, so a stolen access token dies the moment the session is revoked. Refresh tokens are single use and rotate with an atomic Lua compare-and-swap.\n\nThe frontend is React with TanStack Query for server state and Zustand for the in-memory access token. It runs on AWS: the app on S3 behind CloudFront, the API on Fargate behind an ALB, secrets in SSM, all in Terraform, deployed by GitHub Actions through OIDC. I also migrated from MongoDB to Postgres and Redis, then did a hardening pass: tokens leaking into logs, lost unique constraints, and production config that could boot at localhost.`,
          keyPoints: [
            'Product: user, workspace, project, task, roles on the membership',
            'Backend layering: routes, controllers with Zod, services with Drizzle',
            'Auth: authenticate checks JWT, user and Redis session',
            'Delivery: Terraform, Fargate, CloudFront, OIDC',
            'Ends with the migration and the hardening pass, which is the credibility',
          ],
        },
        {
          id: 'aov-pitch-2min-2',
          kind: 'code-fill',
          bridge: 'You said the layers are routes, controllers, services. Let me check the vocabulary.',
          interviewer: 'Fill in the two libraries that sit in the controller and service layers.',
          lang: 'text',
          template: `routes -> controllers (validate with ___) -> services (SQL through ___) -> Postgres / Redis`,
          blanks: [['Zod', 'zod'], ['Drizzle', 'Drizzle ORM', 'drizzle-orm']],
          explanation: 'Controllers parse params, body and query with Zod schemas, which throw a ZodError that becomes a 400. Services are plain functions that import the Drizzle db directly; there are no repository interfaces or dependency injection.',
        },
        {
          id: 'aov-pitch-2min-3',
          kind: 'open',
          bridge: 'You used a JWT but then said a stolen token dies on revocation. JWTs are stateless.',
          interviewer: 'How can a stolen access token die the moment a session is revoked if JWTs are stateless?',
          modelAnswer: `Because I deliberately did not make it purely stateless. The JWT carries the user id and a session id, and on every request the middleware verifies the signature, loads the user from Postgres, and then reads the session hash from Redis. If the session is gone or marked invalid, the request is rejected even though the token signature is perfectly good.\n\nSo logout, log out everywhere, change password and reset password all just delete sessions in Redis. That is a server-side allowlist: no session means deny.\n\nThe honest cost is that I do one Postgres read and one Redis read on every authenticated request, which is most of the statelessness benefit gone. What the JWT still buys me is a cheap CPU-only rejection of garbage and expired tokens before I touch any store.`,
          keyPoints: [
            'JWT carries userId and sessionId',
            'Middleware checks signature, active user in Postgres, live session in Redis',
            'Revocation is a delete in Redis; it works as an allowlist',
            'Admits the per-request cost and that the JWT is nearly redundant',
          ],
          code: {
            lang: 'typescript',
            caption: 'backend/src/services/auth.service.ts:519-549 (abridged) - the session read that makes revocation instant',
            source: `const session = await getSession(sessionId);
if (!session) {
  throw new UnauthorizedException("Session not found");
}
if (session.isValid !== "1") {
  throw new UnauthorizedException("Session has been revoked");
}
if (session.userId !== userId) {
  throw new UnauthorizedException("Invalid Session");
}`,
          },
        },
        {
          id: 'aov-pitch-2min-4',
          kind: 'mcq',
          bridge: 'OK. You also said the deploy is gated. In what order does the backend deploy really run?',
          interviewer: 'Which order matches the backend deploy workflow?',
          options: [
            { text: 'Build image, push latest, run migrations at container start, deploy.', why: 'Wrong on three counts: latest is moved only after the scan, tests gate the job, and migrations run as a separate one-off task, not at container start.' },
            { text: 'Verify (lint, build, coverage-gated tests), push the SHA-tagged image, wait for the ECR scan, move latest, run migrations as a one-off task, update the service.', why: 'Correct. Autoscaling can launch tasks from latest at any moment, so latest must never point at an unscanned image, and migrations land before any new task serves traffic.' },
            { text: 'Run Terraform apply, then push the image, then run tests.', why: 'The backend deploy does not run Terraform apply, and tests run first, not last.' },
            { text: 'Push image, update service, then run the scan as a post-deploy check.', why: 'A post-deploy scan would let an unscanned image serve traffic. The scan gates the promotion of latest.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-pitch-2min-5',
          kind: 'open',
          bridge: 'Last one on the pitch. Which sentence is the weakest?',
          interviewer: 'If I wanted to find the weakest sentence in what you just told me, where would I dig?',
          modelAnswer: `I would dig at the delivery and cookie claims, and I would rather tell you than have you find it. I said the deploy is gated, but the approval step depends on required reviewers configured in GitHub settings, which I cannot prove from the repository. I also expect the manual rollback workflow does not actually switch images, because it registers a new task definition revision but then calls update-service without passing it. I read that from the workflow, I have not run it.\n\nThe other one is the refresh cookie. In the deployed shape the app and the API are on different sites, and the cookie is SameSite Lax, so I expect silent refresh to fail there even though it works on localhost. I have not observed it.\n\nSo I say the verified things as facts and these as expectations, and they are all written down.`,
          keyPoints: [
            'Approval gate depends on GitHub Environment settings not visible in the repo',
            'Rollback workflow likely redeploys the current revision',
            'Cross-site Lax cookie expected to break silent refresh; unobserved',
            'Says expectation, not fact, for what was not run',
          ],
        },
      ],
      takeaway: 'Every sentence of the two-minute pitch should map to code you can open. Name the unverified parts yourself and say expect, not does.',
    },
    {
      id: 'aov-pitch-5min',
      title: 'The 5-minute pitch in five beats',
      level: 'core',
      setup: 'You are given a full five minutes. The source structures it as five beats of about a minute each: product, architecture, interesting engineering, delivery and honesty. The interviewer tests each beat.',
      steps: [
        {
          id: 'aov-pitch-5min-1',
          kind: 'open',
          interviewer: 'We have time. Take me through the project properly, and structure it so I can follow.',
          modelAnswer: `I will do it in five beats. First the product: it is a Jira-lite where the domain is user, workspace, project, task. A user belongs to many workspaces through a membership row that carries a role. Tasks have status, priority, assignee, due date and a generated code, and there is a dashboard, a filterable paginated table, invites, sessions management, password reset, email verification and Google sign-in.\n\nSecond, architecture: a layered monolith on purpose, one Express process, one Postgres, one Redis, because registration writes several tables in one transaction. Postgres holds durable relational data, Redis holds sessions, single-use tokens and rate-limit counters.\n\nThird, the engineering I would call out: the auth design with rotation done in Lua, tenancy scoping by workspace id on every query, and the failure posture: refuse to boot with bad config, a health check that really pings the stores, graceful shutdown. Fourth, delivery: Terraform, OIDC, scan before latest, migrations as a one-off task. Fifth, honesty: one environment, a self-signed cert, Redis as a hard dependency, and the cookie topology.`,
          keyPoints: [
            'Five beats: product, architecture, engineering, delivery, honesty',
            'Layered monolith chosen for transactional boundaries',
            'Three engineering highlights: auth, tenancy scoping, failure posture',
            'Honesty beat is deliberate: interviewers go looking for those weaknesses anyway',
          ],
        },
        {
          id: 'aov-pitch-5min-2',
          kind: 'oneword',
          bridge: 'You mentioned one environment. How many exactly?',
          interviewer: 'How many AWS environments does the repo define?',
          accepted: ['one', '1', 'single'],
          explanation: 'There is exactly one, named dev, and it is the only one, so it is effectively production. That is why PLAN.md notes that every environment equals prod safety rail is dead code today, for example ECR tag immutability.',
        },
        {
          id: 'aov-pitch-5min-3',
          kind: 'open',
          bridge: 'You said the app and the API are separate origins. That sounds like a choice with a cost.',
          interviewer: 'Why is the API not behind CloudFront like the frontend?',
          modelAnswer: `The infra script has a comment that says it directly: putting dynamic, cookie-authenticated responses behind a CDN risks caching one user's response and serving it to another. So the static app goes through CloudFront to a private S3 bucket, and the browser talks to the API straight at the ALB.\n\nThe cost is real. The app and the API end up on different registrable domains, so they are different sites, which interacts badly with a SameSite Lax refresh cookie, and every call becomes a CORS request with credentials, so there are preflights.\n\nThe clean answer is one parent domain for both, app dot and api dot, with the cookie domain set to the parent. A CloudFront behaviour for slash api with no caching and cookie forwarding is the other option. I have not built either yet because both need a real domain.`,
          keyPoints: [
            'Reason in update-urls.sh: do not cache dynamic cookie-authenticated responses',
            'Cost: different sites, CORS preflights, SameSite interaction',
            'Fix: shared registrable domain or a no-cache CloudFront /api behaviour',
            'Both fixes wait on a real domain',
          ],
        },
        {
          id: 'aov-pitch-5min-4',
          kind: 'mcq',
          bridge: 'Beat five. Which of these did you actually list as a known gap?',
          interviewer: 'Which of these is NOT something the honesty beat of the pitch admits?',
          options: [
            { text: 'The ALB certificate is self-signed because there is no domain yet.', why: 'This is listed in the honesty beat and in PLAN.md.' },
            { text: 'Redis being down takes the API down, because the limiter and sessions both depend on it.', why: 'Also listed: Redis is a hard dependency of every request.' },
            { text: 'The load test proved the API handles a stated number of requests per second.', why: 'Correct. The pitch makes no such claim; the load-test README itself says not to quote its numbers as capacity.' },
            { text: 'The frontend and API are on different sites, so refresh-cookie behaviour needs verifying on a shared parent domain.', why: 'Also listed in the honesty beat, framed as something to verify rather than a known fact.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'aov-pitch-5min-5',
          kind: 'open',
          bridge: 'I have to cut you short in the middle of beat three. Did you lose the story?',
          interviewer: 'You have two more minutes of material but I only have thirty seconds left. What do you do?',
          modelAnswer: `Nothing is lost, because each pitch is a strict superset of the shorter one, and I rehearse them so I can stop at any beat. If I have thirty seconds, I go back to the thirty-second version: what it is, the stack, the auth design and the proof it is real.\n\nIf I am cut off in beat three, I jump straight to the honesty beat in one sentence, because that is the part that separates a thought-through system from a tutorial: one environment, a self-signed cert, Redis as a hard dependency and an unverified cookie topology, all written down.\n\nThen I ask which part they want to go deeper on, because the follow-up questions are where I can show the code. The pitch exists to earn that question, not to be recited in full.`,
          keyPoints: [
            'Pitches nest, so any can be cut at a beat boundary',
            'Fall back to the 30-second form, then the honesty beat',
            'Goal of the pitch is to earn a targeted follow-up',
          ],
        },
      ],
      takeaway: 'Hold the order of the five beats and always spend the last one on honest limits. That is the part interviewers would otherwise find on their own.',
    },
    {
      id: 'aov-features',
      title: 'Feature inventory: what really exists and what does not',
      level: 'warmup',
      setup: 'A Jira-style project manager invites the question of how much of Jira you built. The interviewer wants to hear exact scope, including what is not there, and whether your docs match your code.',
      steps: [
        {
          id: 'aov-features-1',
          kind: 'open',
          interviewer: 'What can a user actually do in AstriX today, and what does it not do?',
          modelAnswer: `Identity first: email and password sign up and sign in, Google sign in, forgot and reset password, email verification that is advisory and never blocks login, change password, profile update and account deletion. Sessions: a list of active devices with user agent and IP, revoke one, log out everywhere.\n\nWorkspaces: create several, switch between them, edit, delete as owner, and per-workspace analytics for total, overdue and completed tasks. Membership: invite by a shareable link, regenerate it, change a role, remove a member, leave. Projects and tasks: create, edit, delete, assign to a member, status, priority, due date, server-side filters and pagination.\n\nWhat is explicitly not built: comments, attachments, notifications, an activity log, search, real-time with WebSockets, a background job queue, billing and a second environment. I verified that by absence in the backend source. Also a helper called cacheAside exists but nothing calls it.`,
          keyPoints: [
            'Identity, sessions, workspaces, membership, projects, tasks',
            'Email verification is advisory, never gates login',
            'Not built: comments, attachments, notifications, activity log, search, WebSockets, job queue, billing',
            'cacheAside is defined and unused',
          ],
        },
        {
          id: 'aov-features-2',
          kind: 'mcq',
          bridge: 'Let me check you can tell the real from the aspirational.',
          interviewer: 'Which of these exists in the code today?',
          options: [
            { text: 'Real-time task updates over WebSockets.', why: 'Not built. A future WebSocket layer would need a Redis adapter, but there is none today.' },
            { text: 'A background job queue that sends the emails.', why: 'Not built. Email is sent inline in the request and failures are swallowed; a queue is on the roadmap as SQS.' },
            { text: 'A device list with revoke-one and log-out-everywhere.', why: 'Correct. GET /auth/sessions, DELETE /auth/sessions/:id and POST /auth/logout-all are all routes backed by Redis session sets.' },
            { text: 'An activity log of who changed which task.', why: 'Not built. It is listed among the explicit absences and in the roadmap.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'aov-features-3',
          kind: 'oneword',
          bridge: 'You mentioned dead code. Name it.',
          interviewer: 'What is the name of the caching helper that exists in cache.ts but is called nowhere?',
          accepted: ['cacheAside', 'cache aside', 'cache-aside'],
          explanation: 'cacheAside is defined in backend/src/services/redis/cache.ts but a grep of backend/src finds only its definition. It is the obvious tool for caching role and user lookups, which is why it appears in the scaling plan.',
        },
        {
          id: 'aov-features-4',
          kind: 'code-bug',
          bridge: 'Every route except the auth ones should be authenticated. Spot the one that is not.',
          interviewer: 'Here is the router mounting block. Which line leaves a domain open to anonymous callers?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/app.ts:199-207, with one line broken',
            source: `app.use(BASE_PATH + "/auth", authRoutes);
app.use(BASE_PATH + "/user", authenticate, userRoutes);
app.use(BASE_PATH + "/workspace", workspaceRoutes);
app.use(BASE_PATH + "/project", authenticate, projectRoutes);
app.use(BASE_PATH + "/task", authenticate, taskRoutes);
app.use(BASE_PATH + "/member", authenticate, memberRoutes);`,
          },
          bugLines: [3],
          explanation: 'Only /auth is meant to be public (and even there individual routes add authenticate). The workspace router has lost its authenticate middleware, so req.user is never set and every controller that reads req.user would crash or, worse, run unauthenticated.',
          fixedSource: `app.use(BASE_PATH + "/workspace", authenticate, workspaceRoutes);`,
        },
        {
          id: 'aov-features-5',
          kind: 'open',
          bridge: 'Your README disagrees with what you just said.',
          interviewer: 'The README lists plural routes like /api/users and mentions MongoDB and Passport. Which is right, and why is the README wrong?',
          modelAnswer: `The code is right, and I say so up front. The real mounts are singular: user, workspace, member, project and task, the default port is 8000, and Swagger is only mounted outside production. The README still describes the MongoDB, Mongoose and Passport stage, none of which is in the code any more.\n\nIt is a documentation lag from the migration, and I recorded it as a Gap in my interview guide rather than quietly trusting either source. The same pattern shows up in the architecture doc, which still says Mongo in a dozen places, in the infra README, and in a header comment in the ECS Terraform module.\n\nWhat I would change is process: update docs in the same change as the behaviour. For this repo I would fix the README and architecture doc first because those are the first things a reader sees.`,
          keyPoints: [
            'Code wins: singular mounts, port 8000, Swagger only when not production',
            'README, Architecture.md, infra README and an ECS comment still describe MongoDB',
            'Treats doc drift as a named Gap, not a hidden problem',
            'Fix is process: docs travel with the change',
          ],
        },
      ],
      takeaway: 'State the scope exactly, including the absences, and treat the code as the authority over the older docs.',
    },
    {
      id: 'aov-stack',
      title: 'Stack choices and the alternatives you weighed',
      level: 'core',
      setup: 'The interviewer goes down your stack table asking for the reason behind each choice and what the alternative would have cost. They are looking for decisions, not a list of libraries.',
      steps: [
        {
          id: 'aov-stack-1',
          kind: 'open',
          interviewer: 'Why this backend stack: Node, Express, Postgres, Drizzle, Redis? What else did you consider?',
          modelAnswer: `Node and TypeScript because I wanted one language across client and server and shared vocabulary with Zod. Go would be faster, but I wanted that. NestJS gives structure, but it is heavy for one person and one deployable. Express because I want to control middleware order, and the order is the design here. Fastify is faster and schema-first, and I would look at it again.\n\nPostgres because the domain is relational: foreign keys, transactions, composite and partial indexes, count filter aggregates. Drizzle because the SQL stays visible and the migrations are plain SQL I can hand-edit, which I needed for the repair migration. Prisma has a heavier engine and less SQL control.\n\nRedis because I want TTL-native storage, atomic Lua and GETDEL, and counters shared across tasks. I weighed Memcached, which has no Lua or data structures, DynamoDB TTL, and Postgres tables with a sweeper job.`,
          keyPoints: [
            'Node and TypeScript: one language, shared Zod vocabulary',
            'Express for explicit middleware order; alternatives Fastify, NestJS',
            'Postgres for relational integrity; Drizzle for visible, editable SQL',
            'Redis for TTL, Lua, GETDEL, shared counters; alternatives Memcached, DynamoDB TTL, Postgres sweeper',
          ],
        },
        {
          id: 'aov-stack-2',
          kind: 'mcq',
          bridge: 'You use symmetric JWTs. Defend that.',
          interviewer: 'Why HS256 rather than RS256 for the JWTs?',
          options: [
            { text: 'HS256 is more secure than RS256 in general.', why: 'Not true. Asymmetric signing is the stronger choice when verifiers must not be able to mint tokens. This is a different trade-off, not a security win.' },
            { text: 'One service both signs and verifies, so a shared secret is enough and cheaper; RS256 or EdDSA matters when other services must verify without being able to mint.', why: 'Correct. The residual risk is secret strength, and verification pins algorithms to HS256 and audience to user so alg none and key confusion are rejected.' },
            { text: 'RS256 is not supported by the jsonwebtoken library.', why: 'It is supported. The choice is about architecture, not library support.' },
            { text: 'HS256 tokens cannot be revoked, which is a feature.', why: 'Revocation here comes from the Redis session, not from the algorithm. Neither HS256 nor RS256 revokes on its own.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-stack-3',
          kind: 'open',
          bridge: 'And passwords?',
          interviewer: 'You use bcryptjs at cost 10. Is that good enough?',
          modelAnswer: `It is the library default and acceptable, but I would call it low by current guidance, and I would say that before you do. I chose bcryptjs because it is pure JavaScript with no native build on the Alpine image. The alternative is argon2, which is stronger but needs a native build.\n\nIf I hardened it I would raise the cost or move to argon2id, and I would benchmark so a login stays under roughly a quarter of a second. One thing to remember if I change it: the login path burns the same bcrypt cost against a dummy hash when the email is unknown, so that dummy hash has to be regenerated with the new cost, otherwise the timing equalisation quietly breaks.\n\nBcrypt is also CPU-bound on Node's main thread in the pure JS version, which is another reason the rate limiter in front of login matters.`,
          keyPoints: [
            'Cost 10 is the default; low by current guidance',
            'bcryptjs avoids a native build; argon2id is the stronger alternative',
            'Dummy-hash compare must match the new cost to keep timing equal',
            'Rate limiter protects the CPU-bound hash',
          ],
        },
        {
          id: 'aov-stack-4',
          kind: 'mcq',
          bridge: 'One infra detail people get wrong about this repo.',
          interviewer: 'Where do the production Postgres and Redis instances come from in the Terraform?',
          options: [
            { text: 'An RDS instance and an ElastiCache cluster defined in the infra modules.', why: 'Wrong, and a claim the repo cannot back. Nothing in infra provisions either; the source tells you never to say RDS or ElastiCache.' },
            { text: 'Externally managed: DATABASE_URL and REDIS_URL are SSM parameters whose real values an operator sets out of band, with ignore_changes on the value.', why: 'Correct. Terraform creates the parameters as CHANGE_ME placeholders and the app refuses to boot until a human sets them. RDS and ElastiCache are the roadmap next step.' },
            { text: 'Docker containers run as sidecars in the same Fargate task.', why: 'No. The task runs one Express container; the compose file with Postgres and Redis is only for local development.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-stack-5',
          kind: 'open',
          bridge: 'Last on infrastructure choices.',
          interviewer: 'Why Fargate, and why SSM Parameter Store rather than Secrets Manager?',
          modelAnswer: `One container service, predictable shape, a long-lived connection pool to Postgres and Redis. Fargate removes host patching and gives per-task isolation and autoscaling on CPU and memory behind an ALB with health checks. EKS is operational overhead I cannot justify for one service. Lambda fights a persistent pg pool, adds cold starts, and makes connection counts awkward without a proxy.\n\nThe cost is that Fargate is pricier per vCPU than packed EC2, and private subnets need a NAT gateway, which I accepted as one NAT as a documented cost trade-off. Tasks are 0.5 vCPU and 1 GiB with a range of one to four.\n\nSSM SecureString with a customer-managed KMS key is cheap and simple, injected through the task definition secrets block. Secrets Manager earns its price when you need managed rotation, which I do not use. The consequence is that JWT secret rotation is not graceful today: changing the secret invalidates every token.`,
          keyPoints: [
            'Fargate: no hosts to patch, per-task isolation, autoscaling; EKS and Lambda rejected with reasons',
            'Costs: higher per-vCPU price and a NAT gateway',
            'SSM SecureString plus KMS CMK: cheap, no rotation',
            'No graceful JWT secret rotation; a kid and two accepted secrets would fix it',
          ],
        },
      ],
      takeaway: 'Every stack choice should come with the alternative you rejected and the cost you accepted, and you should say where the repo does not contain what people assume it does.',
    },
    {
      id: 'aov-architecture',
      title: 'Architecture: a layered monolith on AWS',
      level: 'core',
      setup: 'The interviewer asks for the whole system on a whiteboard, then challenges the monolith decision, the CDN topology and the single points of failure.',
      steps: [
        {
          id: 'aov-architecture-1',
          kind: 'open',
          interviewer: 'Walk me through the architecture, browser to database.',
          modelAnswer: `The browser loads a React app from CloudFront, which reads a private S3 bucket through Origin Access Control. The app then calls the API directly at an ALB over HTTPS with CORS and credentials. The ALB forwards to ECS Fargate tasks in private subnets, each running one Express container.\n\nThe container talks to Postgres for durable data and Redis for sessions, single-use tokens and rate-limit counters, and reaches Google and Resend through a NAT gateway. Secrets are SSM SecureStrings encrypted with a customer-managed KMS key and injected into the task definition. Everything is Terraform modules wired in one root module, and CI is GitHub Actions authenticating by OIDC.\n\nInside the API the order is helmet, request-id logging, metrics, JSON body, cookies, CORS, rate limit, then routes. Protected routes run authenticate, then controllers parse with Zod, resolve the caller's role in the workspace from the URL, check a permission, and call a service that runs the SQL.`,
          keyPoints: [
            'SPA through CloudFront and OAC to private S3; API direct at the ALB',
            'Fargate tasks in private subnets; Postgres and Redis external; NAT for egress',
            'SSM SecureString with KMS CMK injected as task secrets; OIDC for CI',
            'Middleware order inside Express is part of the design',
          ],
          code: {
            lang: 'text',
            caption: 'backend/src/app.ts pipeline order (source section 4.3)',
            source: `helmet -> pino-http (x-request-id) -> metrics timer -> express.json(1mb) -> cookieParser
 -> cors -> apiLimiter(300/15min/IP, skips /health) -> [swagger if not prod]
 -> /health  /metrics
 -> /api/auth/*  -> controller -> service -> Postgres/Redis
 -> /api/<domain>/* : authenticate -> router -> controller
 -> 404 JSON handler -> errorHandler`,
          },
        },
        {
          id: 'aov-architecture-2',
          kind: 'open',
          bridge: 'You built one process. Everyone says microservices now.',
          interviewer: 'Why a monolith instead of microservices?',
          modelAnswer: `One team, one deployable, and, more importantly, real transactional boundaries. Registration writes a user, an account, a workspace, a membership and then updates the user's current workspace, all in a single Postgres transaction. Splitting that across services would turn ACID into a saga and an eventual-consistency story I do not need.\n\nOperationally it is one image, one ECS service, one set of alarms. It is organised by technical layer, routes then controllers then services, not by domain, so I would call it a layered monolith rather than a modular monolith. The cost is that workspace, project and task code reference each other freely.\n\nIf I had to split, the first seam is not the core domain. It is email and notifications, which are already side-effect-only, as a queue-backed worker running as a second ECS service from the same image. A modular monolith with explicit domain interfaces would probably be better as the code grows.`,
          keyPoints: [
            'Registration is one ACID transaction across five writes',
            'Layered by technical role, so a layered monolith, not a modular one',
            'First seam to split: queue-backed worker for email',
            'Concedes modular monolith as the next step',
          ],
        },
        {
          id: 'aov-architecture-3',
          kind: 'mcq',
          bridge: 'You said the API is not behind the CDN.',
          interviewer: 'What does the infra script give as the reason the API is hit directly at the ALB?',
          options: [
            { text: 'CloudFront cannot forward the Authorization header.', why: 'It can. The reason is about caching, not header support.' },
            { text: 'Caching dynamic, cookie-authenticated responses could leak one user\'s response to another.', why: 'Correct. update-urls.sh states this reasoning, and the source also notes an earlier /api behaviour was removed.' },
            { text: 'ALBs are cheaper than CloudFront for dynamic traffic.', why: 'Cost is not the stated reason, and nothing in the source makes that comparison.' },
            { text: 'The ALB terminates TLS 1.3 and CloudFront does not.', why: 'Not the stated reason; both can terminate TLS.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-architecture-4',
          kind: 'code-fill',
          bridge: 'One more consequence of that topology: how does Express know the client IP?',
          interviewer: 'Complete the setting that makes req.ip the real client address behind the ALB.',
          lang: 'typescript',
          template: `app.set("___", ___);`,
          blanks: [['trust proxy'], ['1']],
          explanation: 'With one hop between the client and Express (the ALB), trust proxy of 1 reads the forwarded address. False would put every client in one rate-limit bucket; too high would let a client spoof X-Forwarded-For. Note the app.ts comment still says CloudFront to ALB to Express, which no longer matches the topology.',
        },
        {
          id: 'aov-architecture-5',
          kind: 'open',
          bridge: 'Where does this design fall over first?',
          interviewer: 'Where are the single points of failure, and what happens if the NAT gateway dies?',
          modelAnswer: `One NAT gateway serving egress for both availability zones, Redis and Postgres as single external dependencies, and the single environment. The tasks and the ALB span two AZs, so losing a task or a zone for compute is survivable.\n\nIf the NAT dies, the tasks stay up but cannot reach Google or Resend, so Google sign-in and email fail. Whether Postgres and Redis keep working depends on where they are hosted, and in this repo they are external, so I would not promise anything about that path.\n\nThe Redis one worries me more: Redis is on the path of every request, because sessions and the global rate limiter both use it, and express-rate-limit fails closed by default. A Redis outage is a full API outage. I would set passOnStoreError so the limiters fail open, and accept that sessions cannot fail open without losing revocation.`,
          keyPoints: [
            'Single NAT, single external Postgres and Redis, single environment',
            'NAT failure: no egress to Google and Resend; tasks stay up',
            'Redis outage is a full API outage; limiter fails closed by default',
            'passOnStoreError for limiters; sessions stay a deliberate availability trade',
          ],
        },
      ],
      takeaway: 'Draw the picture in the same order the request travels, and defend the monolith with the registration transaction rather than a slogan.',
    },
    {
      id: 'aov-layering',
      title: 'Monorepo layout and the controller pattern',
      level: 'warmup',
      setup: 'A reviewer opens your repo and asks how it is organised and what a request looks like inside the code. They will check whether the layering is a convention or a mechanism.',
      steps: [
        {
          id: 'aov-layering-1',
          kind: 'open',
          interviewer: 'How is the repository organised, and what are the conventions I would need to know to add a feature?',
          modelAnswer: `It is a monorepo with three packages and a workflows folder. Backend is Express and TypeScript with config, db, redis, routes, controllers, services, middlewares, providers, validation and utils. Client is the React and Vite app. Infra is Terraform: one root module for the dev environment and modules for networking, security, IAM, ECR, ALB, ACM, parameter store, ECS and CloudFront with S3.\n\nThe conventions: app.ts assembles the Express app with no listen call so tests can import a fully wired app, and index.ts owns startup and shutdown. Errors are one class family, AppError with a status code and an error code. Every controller is wrapped by asyncHandler, because Express 4 does not catch async rejections. Success bodies are message plus entity, and login returns access_token in snake case, which a contract test pins.\n\nOne manual sync point: the client mirrors the permission map from the backend, so the two copies can drift.`,
          keyPoints: [
            'backend, client, infra, workflows; docker-compose for local stores',
            'app.ts is pure assembly; index.ts owns lifecycle',
            'AppError family, asyncHandler wrapper, contract-pinned response shapes',
            'Client permission map is a manual mirror, not a shared package',
          ],
        },
        {
          id: 'aov-layering-2',
          kind: 'code-fill',
          bridge: 'Show me the shape of one controller.',
          interviewer: 'Fill in two of the four stages every protected controller runs: validate the body, then check the permission.',
          lang: 'typescript',
          template: `const body = createTaskSchema.___(req.body);
const { role } = await getMemberRoleInWorkspace(userId, workspaceId);
roleGuard(role, [Permissions.___]);`,
          blanks: [['parse'], ['CREATE_TASK']],
          explanation: 'The four stages are parse (Zod throws ZodError, a 400), resolve role (404 if the workspace is missing, 401 if you are not a member), authorise (roleGuard throws 403), then act (the service runs SQL scoped by workspaceId).',
        },
        {
          id: 'aov-layering-3',
          kind: 'oneword',
          bridge: 'You mentioned Express 4. What does it not do for you?',
          interviewer: 'Which wrapper turns a rejected promise in an async controller into a call to next(error)?',
          accepted: ['asyncHandler', 'async handler'],
          explanation: 'asyncHandler wraps each controller so a thrown or rejected error reaches the central error handler. Express 4 does not catch rejected promises in async handlers by itself.',
        },
        {
          id: 'aov-layering-4',
          kind: 'mcq',
          bridge: 'Why is app.ts separate from index.ts?',
          interviewer: 'What is the main reason buildApp lives in app.ts and does not call listen?',
          options: [
            { text: 'So tests can build a fully wired app without opening a port or needing Postgres at import time.', why: 'Correct. index.ts owns the process lifecycle, the production config guard, the Postgres check and graceful shutdown.' },
            { text: 'Because Express 4 forbids calling listen in the same file as routes.', why: 'No such rule exists. It is a design choice for testability.' },
            { text: 'To let ECS call buildApp directly.', why: 'ECS runs node dist/index.js; it does not import the app.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aov-layering-5',
          kind: 'open',
          bridge: 'No repository interfaces, no dependency injection. Is that a smell?',
          interviewer: 'Services import the database directly. Doesn\'t that make the code hard to test and hard to change?',
          modelAnswer: `It trades swap-ability for simplicity, and I chose that on purpose. The migration plan says explicitly that no repository interfaces, no dependency injection and no composition root were added. Services are plain functions that import db.\n\nThe testing answer is that I do not mock the database. The suite starts a real Postgres 16 and Redis 7 with Testcontainers, runs the real migrations, seeds roles and truncates between tests, so tests exercise real constraints, transactions, GETDEL and the Lua script. Dependency injection would only matter if I wanted to swap the store, and I do not.\n\nWhere it does cost me: workspace, project and task code reference each other freely, so a regrouping into domain modules is a refactor I would eventually want. Keeping services as plain functions is what would make that mechanical rather than painful.`,
          keyPoints: [
            'Deliberate: no repository interfaces, no DI, no composition root',
            'Tests use real containers instead of mocks',
            'Cost: weak domain boundaries; plain functions keep regrouping mechanical',
          ],
        },
      ],
      takeaway: 'The layering is a convention enforced by tests and shape, not by tooling, so say which parts are mechanisms (asyncHandler, error classes) and which are discipline.',
    },
    {
      id: 'aov-data-model',
      title: 'The data model: seven tables, deliberate delete rules',
      level: 'core',
      setup: 'You are asked to explain the schema on a whiteboard and defend the choices that look unusual: a denormalised workspace id, roles in a table, cascades and no-action keys.',
      steps: [
        {
          id: 'aov-data-model-1',
          kind: 'open',
          interviewer: 'Walk me through your data model decisions.',
          modelAnswer: `Seven tables. Users and accounts are separate so one person can have several login identities, email and Google, with a unique provider plus provider id. Workspaces own projects and tasks, and workspace members is the many-to-many with a role id and a unique user plus workspace pair. IDs are Postgres-generated UUIDs, and status, priority, role and provider are native Postgres enums, so bad values fail in the database and not only in Zod.\n\nForeign keys carry deliberate delete rules: cascade for things that die with the parent, which is members, projects and tasks; set null for the task assignee and the user's current workspace; no action for owner and created-by, so you cannot silently orphan history by deleting a user. Indexes follow query shapes: workspace plus created-at for newest-first lists and workspace plus status for filters.\n\nTasks.workspace_id is denormalised on purpose so tenancy filtering and indexing need no join.`,
          keyPoints: [
            'users and accounts split for multiple identities; unique (provider, provider_id)',
            'workspace_members is the many-to-many with role_id and a unique pair',
            'Native enums, UUID ids',
            'Cascade, set null and no action chosen per relationship',
            'Indexes shaped by the real queries',
          ],
        },
        {
          id: 'aov-data-model-2',
          kind: 'mcq',
          bridge: 'Say a workspace is deleted. What happens to people whose current workspace it was?',
          interviewer: 'What happens to users.current_workspace_id when that workspace row is deleted?',
          options: [
            { text: 'The delete is blocked by the foreign key.', why: 'That is NO ACTION behaviour, used for workspaces.owner_id, not for current_workspace_id.' },
            { text: 'The column becomes NULL automatically (ON DELETE SET NULL), and the client handles it with a home-path helper.', why: 'Correct. Deleting a workspace cascades to members, projects and tasks, and SET NULL leaves users intact.' },
            { text: 'The users are deleted too.', why: 'No. Only members, projects and tasks cascade. Users are never deleted by a workspace delete.' },
            { text: 'It keeps pointing at a dangling id.', why: 'Postgres foreign keys prevent dangling references; here the rule is SET NULL.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-data-model-3',
          kind: 'code-bug',
          bridge: 'Here is the membership table definition. One line defeats a guarantee the join code relies on.',
          interviewer: 'Which line breaks the race guard on joining a workspace?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/db/schema.ts:129-158, with one line broken',
            source: `(t) => ({
  userWorkspaceUnique: index("workspace_members_user_workspace_unique").on(t.userId, t.workspaceId),
  workspaceIdx: index("workspace_members_workspace_id_idx").on(t.workspaceId),
})`,
          },
          bugLines: [2],
          explanation: 'It uses index instead of uniqueIndex, so the same user can be inserted into the same workspace twice and the 23505 unique_violation the join service catches would never fire. The pre-check SELECT alone is a time-of-check to time-of-use race.',
          fixedSource: `userWorkspaceUnique: uniqueIndex("workspace_members_user_workspace_unique").on(t.userId, t.workspaceId),`,
        },
        {
          id: 'aov-data-model-4',
          kind: 'open',
          bridge: 'Why did you denormalise workspace_id onto tasks? What does it cost you?',
          interviewer: 'A task already reaches its workspace through its project. Why store workspace_id on it too, and what can go wrong?',
          modelAnswer: `Two reasons. Every query is scoped by workspace id, so having the column on the row makes tenancy a direct predicate and lets composite indexes lead with it, with no join. That is the filter that stops one tenant reading another's rows by guessing a UUID.\n\nThe risk is that the column can disagree with the project's workspace id, and nothing in the database enforces equality. I enforce it in the application: the create service loads the project and rejects the call if project workspace id does not match the workspace in the URL.\n\nThe proper fix is a composite foreign key from project id plus workspace id to projects, which needs a unique index on projects id plus workspace id. I would add it now. It is a small migration and it removes a whole class of bugs by moving the invariant from convention into the schema.`,
          keyPoints: [
            'Denormalised so tenancy is a direct, indexable predicate',
            'No DB constraint keeps tasks.workspace_id equal to the project workspace',
            'App check in createTaskService is the current guard',
            'Composite FK with a unique index on projects (id, workspace_id) is the fix',
          ],
        },
        {
          id: 'aov-data-model-5',
          kind: 'open',
          bridge: 'Roles are in a table, but you said the permissions are in code. That sounds redundant.',
          interviewer: 'Why do roles live in a table when authorisation reads a static map?',
          modelAnswer: `The table exists so workspace members can have a real foreign key to a role and so the client can list assignable roles. The permissions column is seeded from the same map, but the runtime check reads the static map in code and never that column.\n\nI chose code as the authority because authorisation then needs no extra query and is type-checked. The cost is that changing a permission needs a deploy, and the database column can drift from the map, which is a small honesty point: the column is not the source of truth, and I would say so.\n\nAnd on ids: UUIDs rather than serials because they are non-guessable in URLs and can be generated without a round trip. The price is larger indexes and random insert locality, which UUIDv7 would improve.`,
          keyPoints: [
            'Table gives a real FK and an assignable-roles list',
            'Static map is the authority; DB column is seeded and can drift',
            'Trade-off: deploy to change permissions, no extra query',
            'UUID cost: index size and locality; UUIDv7 mitigates',
          ],
        },
      ],
      takeaway: 'For each table, be ready to say what is enforced by the database and what only by convention, and name the convention-only ones yourself.',
    },
    {
      id: 'aov-env-config',
      title: 'Environments and the configuration map',
      level: 'core',
      setup: 'The interviewer asks how the app runs locally and in AWS, and then how configuration reaches it. They are probing whether you know which settings are required, which are defaults and which are dead.',
      steps: [
        {
          id: 'aov-env-config-1',
          kind: 'open',
          interviewer: 'How does the project run locally, in tests and in production, and how do those differ?',
          modelAnswer: `Locally, docker-compose runs only the two stateful dependencies, Postgres 16 and Redis 7, on non-default host ports so they do not collide with anything installed. The API and the Vite app run on the host. Because the config defaults assume standard ports, a local env file has to point the database and Redis URLs at those compose ports. The migrate script is the same entry point production runs as a one-off task.\n\nTests use Vitest with a global setup that starts real Postgres and Redis containers with Testcontainers, runs migrations, seeds roles, and truncates tables and flushes Redis between tests, with file parallelism off because they share containers. Coverage gates are 90, 85, 90, 90.\n\nProduction is AWS in us-east-1, one environment named dev, Fargate with 512 CPU and 1024 MiB, autoscaling one to four, secrets from SSM, and NODE_ENV production. Postgres and Redis are externally managed, and I should say that plainly.`,
          keyPoints: [
            'Local: compose for the stores; API and SPA on the host',
            'Test: real containers via Testcontainers, truncate between tests, serial files',
            'Prod: one environment named dev in us-east-1; external Postgres and Redis',
            'Same migrate entry point locally and in production',
          ],
        },
        {
          id: 'aov-env-config-2',
          kind: 'oneword',
          bridge: 'Quick fact check on your local setup.',
          interviewer: 'Which host port does the local Postgres container listen on in docker-compose?',
          accepted: ['55432'],
          explanation: 'Postgres is mapped from host 55432 to container 5432 and Redis from 63790 to 6379, deliberately off the defaults. app.config.ts defaults assume 6379 and an empty database URL, so a local env file must set both.',
        },
        {
          id: 'aov-env-config-3',
          kind: 'mcq',
          bridge: 'Let me ask about the trap in your Terraform example file.',
          interviewer: 'The tfvars example sets node_env to development. If someone copies it unchanged, what happens in the container?',
          options: [
            { text: 'Nothing; NODE_ENV does not affect behaviour.', why: 'It does. NODE_ENV gates the production guard, cookie Secure, Swagger and error detail.' },
            { text: 'The production config guard is skipped, cookies lose Secure, Swagger is mounted and 500 responses leak error.message.', why: 'Correct. The variable default is production; the example is the trap, which is why it is named as a Gap.' },
            { text: 'The container fails to start.', why: 'It starts fine, which is the danger: it runs in development mode in AWS.' },
            { text: 'Terraform plan fails with a validation error.', why: 'Nothing validates that value, so plan succeeds.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-env-config-4',
          kind: 'code-fill',
          bridge: 'Show me how a required variable is enforced in code.',
          interviewer: 'Complete getEnv so a missing variable with no default throws.',
          lang: 'typescript',
          template: `const value = process.env[key];
if (value === ___) {
  if (defaultValue !== ___) {
    return defaultValue;
  }
  throw new Error("Environment variable " + key + " is not set");
}`,
          blanks: [['undefined'], ['undefined']],
          explanation: 'getEnv returns the default when one is given and throws otherwise. So variables like the two JWT secrets and the Google client values crash boot when unset, while DATABASE_URL defaults to an empty string and relies on the separate production guard.',
        },
        {
          id: 'aov-env-config-5',
          kind: 'open',
          bridge: 'Configuration usually rots. What has rotted here?',
          interviewer: 'Tell me about config that is wrong, dead or contradictory in the repo.',
          modelAnswer: `Three things I can point to. FRONTEND_GOOGLE_CALLBACK_URL is a required variable with no default, so boot throws without it, but nothing reads it. The backend redirects to the frontend origin plus the workspace path, and the client has no google callback route. It is dead config left over from the Mongo era, and Terraform, a script and the test env all still set it.\n\nSecond, FRONTEND_ORIGIN is parsed as a comma-separated list for CORS, but the OAuth callback uses the raw string for the redirect, so two origins would produce a malformed URL.\n\nThird, COOKIE_DOMAIN has two sources of truth: Terraform sets the ALB name and the update-urls script sets the CloudFront domain. The backend sends the cookie from the ALB origin, so I treat deployed cookie behaviour as unverified. Also, only PORT and NODE_ENV are plain environment values in the task; the sixteen others are secrets from SSM, and everything else such as pool sizes and rate-limit maximums runs on code defaults.`,
          keyPoints: [
            'FRONTEND_GOOGLE_CALLBACK_URL is required but unused',
            'FRONTEND_ORIGIN is a list for CORS but a raw string for the OAuth redirect',
            'COOKIE_DOMAIN set differently by Terraform and by update-urls.sh',
            'Pool sizes and rate-limit maxima run on code defaults in production',
          ],
        },
      ],
      takeaway: 'Know which variables throw at boot, which are guarded for production, and which are dead. Dead config is a credibility test.',
    },
    {
      id: 'aov-flow-login',
      title: 'Flow 1: register and login',
      level: 'core',
      setup: 'The interviewer picks the very first flow and traces it with you, from the form to the database, pushing at the transaction, the timing of login and the shared rate limiter.',
      steps: [
        {
          id: 'aov-flow-login-1',
          kind: 'open',
          interviewer: 'Trace register and then login, from the browser to Postgres and Redis.',
          modelAnswer: `Register: the SPA posts name, email and password. The auth limiter runs, then Zod trims, lowercases and applies the password policy. The service opens one Postgres transaction, checks the email is free, hashes the password with bcrypt, inserts the user, an email account row, a workspace called My Workspace with a fresh invite code, an owner membership, and updates the user's current workspace. Only then does it commit, and a verification token is stored in Redis best effort after the commit.\n\nLogin: the account is found by provider and email, bcrypt compares, and if the account does not exist it compares against a dummy hash so timing is similar and the answer is the same generic 401. Then a Redis session is created, two JWTs are signed with the user and session id, and the refresh token's hash is stored on the session. The response carries the access token in the body and sets the refresh token as an httpOnly cookie. The SPA keeps the access token in Zustand memory.`,
          keyPoints: [
            'One transaction: user, account, workspace, owner membership, current workspace',
            'Verification email is outside the transaction, best effort',
            'Unknown email gets a dummy bcrypt compare and the same 401',
            'Session in Redis, two JWTs, refresh hash on the session, cookie plus in-memory access token',
          ],
        },
        {
          id: 'aov-flow-login-2',
          kind: 'code-bug',
          bridge: 'Here is a version of the login lookup someone wrote. What is wrong with it?',
          interviewer: 'Find the line that turns login into an email-enumeration oracle.',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/services/auth.service.ts:150-189, with one line broken',
            source: `const account = await findAccountByProviderService("EMAIL", email);
if (!account) {
  throw new NotFoundException("User not found");
}
const isMatch = await compareValue(password, user.passwordHash);
if (!isMatch) {
  throw new UnauthorizedException("Invalid email or password");
}`,
          },
          bugLines: [3],
          explanation: 'A 404 with a different message for an unknown email tells an attacker which emails have accounts. The real code throws the same 401 with the same message in both branches and first burns a bcrypt compare against a dummy hash so the two paths take statistically similar time.',
          fixedSource: `await compareValue(password, DUMMY_PASSWORD_HASH);
throw new UnauthorizedException("Invalid email or password");`,
        },
        {
          id: 'aov-flow-login-3',
          kind: 'open',
          bridge: 'Now concurrency. The email check is a plain select.',
          interviewer: 'Two people register the same email at the same instant. What happens?',
          modelAnswer: `Both pass the select check because it is a plain read inside the transaction, not a lock. The second insert then hits the unique index on email and Postgres raises error 23505, unique violation. The join-workspace service catches that code and turns it into a friendly error, but register does not, and the code is not one of my AppError classes, so the handler returns a generic 500.\n\nSo the data is safe, the constraint holds, but the user experience is wrong for that rare race. The fix is to catch 23505 in register and throw the same bad-request error as the pre-check.\n\nThere is a related cost I would also fix: the bcrypt hash runs after BEGIN inside the transaction, so a pool connection sits idle during CPU-bound hashing. With a pool of fifteen and a limiter in front it is acceptable, but hashing before opening the transaction is strictly better.`,
          keyPoints: [
            'Check-then-insert is a TOCTOU race; the unique index is the real guard',
            '23505 is not an AppError, so register returns a generic 500',
            'Fix: catch 23505 and map to the same bad-request error',
            'Hash before BEGIN so the connection is not held during bcrypt',
          ],
        },
        {
          id: 'aov-flow-login-4',
          kind: 'mcq',
          bridge: 'Rate limiting on this flow has a quirk.',
          interviewer: 'The auth limiter allows 5 per 15 minutes with skipSuccessfulRequests. What does that mean for register and login?',
          options: [
            { text: 'Five successful logins per window per IP.', why: 'The opposite: successful requests are not counted.' },
            { text: 'Only failed responses (status 400 and above) count, and register and login share one limiter, so five failures from one IP lock both.', why: 'Correct. Behind NAT or an office IP that is a lockout risk because the key is the IP.' },
            { text: 'Five attempts per email address, regardless of IP.', why: 'The key is the client IP, not the email.' },
            { text: 'The limiter only applies to registration.', why: 'Login and register share the same limiter.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-flow-login-5',
          kind: 'open',
          bridge: 'A couple of edge cases in what you described.',
          interviewer: 'What if the user only ever signed in with Google and then tries a password login? And why does login reject a weak password at the schema?',
          modelAnswer: `A Google-only user has no email account row. Password login looks up the accounts table for the EMAIL provider, so even if a password hash exists it returns the same generic 401. So they cannot use password login until they go through password reset, and note that reset emails go to Google-only users too, but the login would still fail since there is no EMAIL row. I would call that an edge I should handle.\n\nThe login schema reuses the strict password policy, so a weak password is rejected with a 400 before bcrypt runs. That is cheap input rejection, but it leaks the policy and it would lock out any legacy account created under a looser policy. If I were hardening I would validate only presence on login, and apply the policy on register, reset and change.`,
          keyPoints: [
            'Login needs an EMAIL account row; Google-only users get the same 401',
            'Login schema reuses the strict password policy',
            'Cost: leaks the policy and locks out legacy accounts',
            'Fix: presence-only validation on login',
          ],
        },
      ],
      takeaway: 'The first flow is the right place to show transactions, enumeration resistance and the honest edges: the 23505 race and the held connection.',
    },
    {
      id: 'aov-flow-refresh',
      title: 'Flow 2: silent session restore and refresh rotation',
      level: 'deep',
      setup: 'The interviewer takes the hardest flow. The access token lives only in memory, so a reload erases it, and the app has to recover without asking the user to sign in again.',
      steps: [
        {
          id: 'aov-flow-refresh-1',
          kind: 'open',
          interviewer: 'The user reloads the page. The access token was in memory. Walk me through how they stay signed in.',
          modelAnswer: `After reload the Zustand store is empty. The first call, get current user, goes out with no Authorization header and gets a 401. The axios response interceptor sets a refreshing flag and marks the request as retried, then posts to the refresh endpoint with credentials so the httpOnly cookie rides along. I use bare axios for that call, not my API instance, so the interceptor cannot recurse into itself.\n\nOn the server, a refresh limiter allows thirty per window, then I verify the refresh JWT with its own secret, HS256 and audience, load the session from Redis and check it is valid. Then a Lua script compares the stored refresh token hash to the hash of the presented token and, if they match, swaps in the hash of the new one in the same atomic step. The result is rotated, reused or invalid.\n\nOn rotated I return a new access token and set a new cookie, the client stores the token, replays queued requests and retries the original. On reused I delete the session and clear the cookie, and the client redirects to sign in.`,
          keyPoints: [
            'Reload clears memory; the first call 401s and the interceptor triggers refresh',
            'Refresh uses bare axios with credentials to avoid recursion',
            'Server verifies JWT, loads session, runs compare-and-rotate',
            'Rotated returns a new pair; reused kills the session',
          ],
        },
        {
          id: 'aov-flow-refresh-2',
          kind: 'code-fill',
          bridge: 'The atomic part is a script. Show me you understand its outcomes.',
          interviewer: 'Fill in the two outcome strings of the compare-and-rotate script.',
          lang: 'text',
          template: `if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return '___' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return '___'`,
          blanks: [['reused'], ['rotated']],
          explanation: 'A hash mismatch means the presented token was already rotated away, so two parties hold tokens for the session and one is stolen: reused. A match swaps in the new hash and refreshes the TTL in the same atomic step: rotated. Invalid means the session is gone or flagged invalid.',
        },
        {
          id: 'aov-flow-refresh-3',
          kind: 'open',
          bridge: 'Why a script? And why a hash of the token?',
          interviewer: 'Why Lua rather than WATCH, MULTI and EXEC, and why store a SHA-256 of the refresh token rather than the token?',
          modelAnswer: `Redis runs a Lua script as a single command on its main thread, so no other client command interleaves. That gives me compare-and-swap in one round trip with no retry loop. With WATCH, a conflict aborts the transaction and I would have to loop. A separate read then write has a race where two requests with the same token both pass the check and both get a valid rotated token, which defeats single use.\n\nThe EXPIRE is inside the script too, so rotation and TTL refresh are one step and a crash cannot leave a session that never expires.\n\nI store the hash so a Redis dump cannot be replayed as tokens. SHA-256 rather than bcrypt is right because the input is a long random JWT, not a low-entropy password, so there is nothing to brute-force and I do not need a slow hash. In a Redis Cluster the script would only work if its keys share a slot; mine touches one key, and I do not run Cluster anyway.`,
          keyPoints: [
            'Lua runs atomically: compare-and-swap in one round trip, no retry loop',
            'Separate HGET then HSET would let two requests both succeed',
            'EXPIRE inside the script keeps rotation and TTL atomic',
            'SHA-256 is fine for high-entropy tokens; a dump is not replayable',
          ],
        },
        {
          id: 'aov-flow-refresh-4',
          kind: 'mcq',
          bridge: 'Your own design has a failure case. Name the result.',
          interviewer: 'Two browser tabs hit refresh at the same instant with the same cookie. What happens?',
          options: [
            { text: 'Both succeed and each gets a different valid token.', why: 'That is precisely what the atomic script prevents.' },
            { text: 'One wins; the other looks like a replay, so the session is invalidated for both tabs, and there is no grace window.', why: 'Correct. It is rare because refresh happens only on a 401 and access tokens last fifteen minutes, but it is real. A short overlap window for the previous hash would fix it.' },
            { text: 'The second tab queues behind the first and then reuses its token.', why: 'The single-flight queue is per tab, in JavaScript memory. Two tabs do not share it.' },
            { text: 'Redis blocks the second call until the first completes and then returns the same pair.', why: 'The script does not return the same pair; the second call fails its compare and is treated as reuse.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-flow-refresh-5',
          kind: 'open',
          bridge: 'You mentioned a queue in the client.',
          interviewer: 'The dashboard fires five queries at once and all five get a 401. What stops five refresh calls?',
          modelAnswer: `The interceptor is single-flight. The first 401 sets a refreshing flag and does the refresh. Every other 401 that arrives while the flag is set does not call refresh; it pushes a resolve and reject pair onto a queue and waits. When the refresh finishes I process the queue with the new token, each queued request gets its header updated and is replayed.\n\nWithout it, five parallel refreshes would rotate the cookie five times, the server would see four of them presenting an already-rotated token, call that reuse and kill the session, so my own app would trip my own theft detector.\n\nThe weakness I would admit is that the queue is module state in one tab, so it does nothing for the two-tab case, and a failed refresh rejects everyone in the queue, which clears auth and sends the user to sign in. That is the right behaviour for a failed refresh, but it is the same outcome as a false reuse detection.`,
          keyPoints: [
            'Flag plus failedQueue: only one refresh in flight',
            'Without it, parallel refreshes trip reuse detection against the app itself',
            'Queue is per tab; does not help cross-tab races',
            'Failed refresh rejects the queue and signs the user out',
          ],
          code: {
            lang: 'typescript',
            caption: 'client/src/lib/axios-client.ts:83-97 (abridged)',
            source: `if (isRefreshing) {
  return new Promise((resolve, reject) => {
    failedQueue.push({
      resolve: (token: string) => {
        originalRequest.headers.Authorization = "Bearer " + token;
        resolve(API(originalRequest));
      },
      reject: (err: unknown) => reject(err),
    });
  });
}
originalRequest._retry = true;
isRefreshing = true;`,
          },
        },
      ],
      takeaway: 'Rotation, atomicity, storing the hash and the single-flight queue are one design. Name its own failure case before you are asked.',
    },
    {
      id: 'aov-flow-task',
      title: 'Flow 3: create a task and how tenancy is enforced',
      level: 'core',
      setup: 'The interviewer picks a mundane write request and asks you to count its cost and explain why a user in one workspace cannot touch another workspace by guessing ids.',
      steps: [
        {
          id: 'aov-flow-task-1',
          kind: 'open',
          interviewer: 'A member creates a task. Trace the request and tell me what it costs.',
          modelAnswer: `The browser sends a preflight, the cors middleware answers before the limiter, then the real POST with a bearer token. The global limiter does one Redis increment. Authenticate verifies the JWT, then does one Postgres read for the user and one Redis read for the session. The controller parses the body and the two ids with Zod, then resolves the caller's role in the workspace from the URL: one query for the workspace and one join of membership with roles. roleGuard checks the permission against the static map. The service loads the project and rejects it if it does not belong to the workspace, checks the assignee is a member if one was given, and inserts the task.\n\nSo about five or six sequential Postgres queries and two Redis calls on the critical path before the response. On success the client invalidates the project analytics and all-tasks keys by prefix, so every cached page and filter combination for that workspace refetches.`,
          keyPoints: [
            'Preflight, limiter, authenticate (user + session), Zod, role lookup, roleGuard, service',
            'About 5-6 sequential Postgres queries and 2 Redis calls',
            'Project must belong to the URL workspace',
            'Client invalidates the all-tasks prefix so filtered views refresh',
          ],
        },
        {
          id: 'aov-flow-task-2',
          kind: 'oneword',
          bridge: 'Now the security property.',
          interviewer: 'Scoping every query by the authorised workspace id defends against which class of attack, abbreviated to four letters?',
          accepted: ['IDOR', 'insecure direct object reference'],
          explanation: 'IDOR, insecure direct object reference: a user from workspace A passing a project or task id belonging to workspace B. The guard authorises the workspace in the URL, and every query then filters by that same workspace id, so B\'s rows never match.',
        },
        {
          id: 'aov-flow-task-3',
          kind: 'code-bug',
          bridge: 'Here is a read someone added. Does it keep the property?',
          interviewer: 'Which line breaks tenant isolation?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/services/task.service.ts, with one line broken',
            source: `export const getTaskByIdService = async (workspaceId: string, projectId: string, taskId: string) => {
  const [task] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId));
  if (!task) {
    throw new NotFoundException("Task not found");
  }
  return { task };
};`,
          },
          bugLines: [5],
          explanation: 'The where clause filters only by task id, so a member of workspace A who passes a task id from workspace B reads it: the controller authorised A, but the query ignores it. The real queries also filter on tasks.workspaceId and projectId.',
          fixedSource: `.where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId)));`,
        },
        {
          id: 'aov-flow-task-4',
          kind: 'mcq',
          bridge: 'The list endpoint joins users and projects.',
          interviewer: 'Why does the list query use a left join for the assignee?',
          options: [
            { text: 'Left joins are always faster than inner joins.', why: 'Not true as a rule; the reason is correctness.' },
            { text: 'The assignee is nullable, and an inner join would silently drop unassigned tasks.', why: 'Correct. A second count query supplies the pagination total.' },
            { text: 'Drizzle does not support inner joins.', why: 'It supports both.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-flow-task-5',
          kind: 'open',
          bridge: 'Search and pagination next.',
          interviewer: 'What is wrong with the keyword filter and the pagination in that list endpoint?',
          modelAnswer: `The keyword is passed to ILIKE as percent, keyword, percent, without escaping percent and underscore. It is parameterised, so there is no SQL injection, but a user can submit a percent to match everything or craft expensive patterns. A leading wildcard also cannot use a B-tree index, so it degrades with table size.\n\nPagination uses LIMIT and OFFSET, which gets linearly slower with page depth because the database still walks the skipped rows. Keyset pagination on created-at and id would not degrade, and there is a second count query for the total.\n\nWhat I would do: escape the wildcards, add max length caps on titles and descriptions in the Zod schemas, move to keyset pagination for deep lists, and consider a trigram or full-text index if search matters. I would not touch any of it before measuring, because at this size nobody would notice.`,
          keyPoints: [
            'ILIKE keyword unescaped: wildcard abuse and no index use; not an injection',
            'OFFSET pagination degrades with depth; keyset on (created_at, id) does not',
            'Add length caps; consider trigram or full-text index',
            'Measure first',
          ],
        },
      ],
      takeaway: 'Authorise the workspace in the URL, then filter every query by that same id. The failure mode is a query that forgets it.',
    },
    {
      id: 'aov-flow-invite',
      title: 'Flow 4: invite and join a workspace',
      level: 'core',
      setup: 'An invite link is a bearer capability. The interviewer asks how it works, how it is raced, and who can see it.',
      steps: [
        {
          id: 'aov-flow-invite-1',
          kind: 'open',
          interviewer: 'Walk me through how someone joins a workspace by invite, and how it could be abused.',
          modelAnswer: `The invite is a capability URL: possessing the code is the authorisation. An owner or admin copies a link built from the app origin and the workspace's invite code. The new user opens it, which is a public route. If they are not signed in they see sign up and sign in with a return URL carrying the invite path; if they are signed in, the app posts to the join endpoint.\n\nThe server looks up the workspace by code, pre-checks membership, loads the member role and inserts a membership row. The unique index on user plus workspace is the real guard, and a 23505 is caught and turned into already a member.\n\nProtections: the code is 128 random bits from crypto, globally unique, and owner or admin can rotate it. Joiners always get the member role. Weak points: codes never expire, and any workspace member can read the code through the workspace endpoint, since only the UI hides it.`,
          keyPoints: [
            'Capability URL: knowing the code grants membership',
            'Join requires authentication; always the MEMBER role',
            '128-bit code, unique index; reset endpoint rotates it',
            'Never expires; the API returns the code to any member',
          ],
        },
        {
          id: 'aov-flow-invite-2',
          kind: 'code-fill',
          bridge: 'Show me the race guard.',
          interviewer: 'Fill in the Postgres error code the join service catches to handle a concurrent double join.',
          lang: 'typescript',
          template: `try {
  await db.insert(workspaceMembers).values({ userId, workspaceId: workspace.id, roleId: role.id });
} catch (error) {
  const code = (error as { code?: string } | undefined)?.code;
  if (code === "___") {
    throw new BadRequestException("You are already a member of this workspace");
  }
  throw error;
}`,
          blanks: [['23505']],
          explanation: '23505 is unique_violation. The pre-check select is a friendly shortcut; the unique index on (user_id, workspace_id) is the real invariant, and catching the error turns the race loser into the same friendly message.',
        },
        {
          id: 'aov-flow-invite-3',
          kind: 'code-bug',
          bridge: 'The invite page passes a return URL to sign-in. This is the helper that decides whether it is safe.',
          interviewer: 'The helper below is supposed to reject open redirects. Where is the bug?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on client/src/lib/helper.ts:20-42, with one line broken',
            source: `const SAFE_RELATIVE_PATH = /^\\//;
export const getSafeReturnUrl = (returnUrl: string | null): string | null => {
  if (!returnUrl) return null;
  const decoded = decodeURIComponent(returnUrl);
  if (!SAFE_RELATIVE_PATH.test(decoded)) return null;
  return decoded;
};`,
          },
          bugLines: [1],
          explanation: 'The pattern only requires a leading slash, so //evil.com passes and navigates to another origin. The real pattern is a slash not followed by a slash, and the real helper also rejects a backslash start, which some browsers normalise to a double slash, and guards decodeURIComponent with a try/catch.',
          fixedSource: `const SAFE_RELATIVE_PATH = /^\\/(?!\\/)/;`,
        },
        {
          id: 'aov-flow-invite-4',
          kind: 'open',
          bridge: 'You said the UI hides the invite code. Is that a control?',
          interviewer: 'What is the authorisation gap around ADD_MEMBER and the invite code, and how do you fix it?',
          modelAnswer: `ADD_MEMBER exists in the permission map and the UI uses it to hide the invite panel, but no API route enforces it. And the get workspace by id endpoint checks only membership, no role guard, so it returns the invite code to every member, including a plain MEMBER. The UI hides it; the API does not. That is the lesson that the client is not a security boundary, and I got it wrong here.\n\nIt matters because a member can already create and edit all tasks, so a leaked link is meaningful data exposure for that workspace.\n\nFix options: return the invite code only when the caller's role has ADD_MEMBER, or move it to a dedicated endpoint behind roleGuard. Beyond that, I would add expiry and a use count to the code and, for sensitive workspaces, make a join an approval request rather than automatic.`,
          keyPoints: [
            'ADD_MEMBER defined but enforced by no route',
            'GET /workspace/:id returns inviteCode to any member',
            'UI gating is UX, not security',
            'Fix: role-gated endpoint or field; add expiry and use count',
          ],
        },
        {
          id: 'aov-flow-invite-5',
          kind: 'open',
          bridge: 'What happens to a brand new user who arrives by invite?',
          interviewer: 'Someone without an account opens an invite link, signs up, and then? Do they land in the workspace?',
          modelAnswer: `No, and that is a documented Gap. The invite page links to sign up with a return URL, but the sign-up page always navigates to sign-in after success and never reads the return URL. So the destination is lost, the user signs in and lands on their own default workspace, and has to reopen the invite link. It is also recorded as a High finding in PLAN.md.\n\nIt works for someone who already has an account because the sign-in page does honour the return URL, and that goes through the safe return URL helper.\n\nThe fix is small: carry the return URL through sign-up into the sign-in navigation, still passing it through the same helper. I would add a test that covers the invite then register path, since that is exactly the path nobody tried by hand.`,
          keyPoints: [
            'Sign-up ignores returnUrl; destination is lost',
            'Existing-account path works through getSafeReturnUrl',
            'Recorded as a High finding in PLAN.md',
            'Fix is small; add a test for invite then register',
          ],
        },
      ],
      takeaway: 'A capability URL needs entropy, a rotation path and a server-side check of who can read it. Here the first two exist and the third does not.',
    },
    {
      id: 'aov-flow-oauth',
      title: 'Flow 5: Google OAuth sign-in and account linking',
      level: 'deep',
      setup: 'The interviewer asks you to explain a hand-rolled authorization-code flow, the state cookie and what happens when a Google identity meets an existing password account.',
      steps: [
        {
          id: 'aov-flow-oauth-1',
          kind: 'open',
          interviewer: 'Walk me through the Google sign-in flow you implemented without Passport.',
          modelAnswer: `It is a manual authorization-code flow. The browser navigates top-level to my API's google endpoint. The server generates a state of thirty-two random bytes, sets it in an httpOnly Lax cookie with a ten-minute life, and redirects to Google with client id, redirect uri, scope and state.\n\nGoogle redirects back to my callback with a code and the state. The server requires the cookie state to equal the query state, clears the cookie, then posts the code and client secret to Google's token endpoint and calls the userinfo endpoint with the access token. It uses the sub as the stable provider id and the email_verified flag.\n\nThen one transaction finds the user by Google identity, or links by verified email, or creates a user and workspace. It creates a session, sets the refresh cookie and redirects to the frontend origin and workspace path. Limits: the state compare is not constant-time, there is no PKCE, and the scope is profile and email, not openid.`,
          keyPoints: [
            'Top-level navigation; state cookie httpOnly, Lax, ten minutes',
            'Callback compares cookie state with query state, then exchanges the code server-side',
            'sub is the provider id; email_verified decides linking',
            'No PKCE, plain string compare for state, scope profile and email',
          ],
        },
        {
          id: 'aov-flow-oauth-2',
          kind: 'mcq',
          bridge: 'You said the state cookie is Lax. Would Strict be better?',
          interviewer: 'Why does a SameSite=Lax state cookie work on the callback from Google?',
          options: [
            { text: 'Lax cookies are always sent on every cross-site request.', why: 'No. Lax withholds cookies on cross-site fetch and XHR and on cross-site POSTs.' },
            { text: 'The callback is a top-level GET navigation, which Lax allows; a Strict cookie would be dropped there.', why: 'Correct. This is why Lax is the right setting for the state cookie, and also why Lax cookies fail on cross-site XHR in the refresh flow.' },
            { text: 'Google sets the cookie itself.', why: 'The cookie is set by my API before the redirect.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-flow-oauth-3',
          kind: 'open',
          bridge: 'Now the interesting part: linking.',
          interviewer: 'A user registered with an email and password. Later someone signs in with Google using the same email. What do you do, and why?',
          modelAnswer: `First, if Google did not confirm the email is verified, I refuse and tell them to log in with their password or verify the email first. Auto-linking without verification would let someone register another person's address on Google and take over the existing account.\n\nSecond, if Google says verified but the existing account never verified its own email, I treat that as a pre-hijacking attempt. Anyone can register a password account for an address they do not own. Now the identity provider has proved who actually owns it, so inside the transaction I wipe the password hash, mark the email verified, and after the transaction I invalidate all of that account's sessions. The earlier registrant's password and sessions do not survive.\n\nThat was where I almost got auth wrong, and it is the part I would walk through on a whiteboard.`,
          keyPoints: [
            'No link unless email_verified is true',
            'Unverified existing account: wipe password hash and mark verified',
            'Invalidate all sessions after the transaction',
            'Pre-hijacking defence',
          ],
          code: {
            lang: 'typescript',
            caption: 'backend/src/services/auth.service.ts:224-251 (abridged)',
            source: `if (user) {
  if (!emailVerified) {
    throw new UnauthorizedException("This email is already registered. Log in with your password, or verify this email with your provider first.");
  }
  if (!user.isEmailVerified) {
    const [reclaimed] = await tx
      .update(users)
      .set({ passwordHash: null, isEmailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    user = reclaimed;
    reclaimedUnverifiedAccount = true;
  }
}`,
          },
        },
        {
          id: 'aov-flow-oauth-4',
          kind: 'oneword',
          bridge: 'A hardening question.',
          interviewer: 'Which OAuth extension, not used here, protects against authorization-code injection even for a confidential client?',
          accepted: ['PKCE', 'proof key for code exchange'],
          explanation: 'PKCE binds the authorization code to a verifier held by the client that started the flow. The server here has a client secret, so PKCE is defence in depth rather than mandatory, but it would also cover code injection.',
        },
        {
          id: 'aov-flow-oauth-5',
          kind: 'open',
          bridge: 'Let me ask about the thing I expect to fail in production.',
          interviewer: 'After Google sign-in the SPA lands on the workspace page and then calls refresh. In the deployed topology, does that work?',
          modelAnswer: `I do not know, and I would not say it does. I have not observed the deployed behaviour, so I say I would expect it to fail, by browser cookie rules, not by testing.\n\nThe refresh cookie is set by the API origin with SameSite Lax. In the deployed shape the app is on a CloudFront domain and the API on an ALB domain, different registrable domains, so cross-site. Browsers do not attach Lax cookies to cross-site XHR, and Chrome also ignores a Lax cookie set by a cross-site subresource response. So I would expect login to work, since the token comes back in the body, but a reload cannot refresh. After Google sign-in the SPA would 401, try refresh without the cookie, and bounce to sign in.\n\nIt works on localhost because the port is not part of a site. To verify, I would load the deployed app, sign in, reload, and watch the Network tab for whether the refresh call carried the cookie.`,
          keyPoints: [
            'Unverified in production; say expect, not does',
            'Cross-site because CloudFront and ALB are different registrable domains',
            'Lax cookies are not attached to cross-site XHR',
            'Localhost is same-site; verify with the Network tab',
          ],
        },
      ],
      takeaway: 'In OAuth, the state cookie and the verified-email linking rule are the two decisions that matter, and the cookie topology is the open question.',
    },
    {
      id: 'aov-flow-reset-logout',
      title: 'Flows 6 and 7: password reset, logout and revocation',
      level: 'core',
      setup: 'The interviewer takes two small flows that look routine and probes for the details that make them secure: single use, enumeration, timing and how a stateless token is revoked.',
      steps: [
        {
          id: 'aov-flow-reset-logout-1',
          kind: 'open',
          interviewer: 'How does password reset work, and what makes the token safe?',
          modelAnswer: `The user submits an email. The limiter allows five per window and counts every request. If the user exists, I generate a random token of thirty-two bytes, store only its SHA-256 in Redis as a key mapping to the user id with a thirty-minute TTL, plus a per-user key so each user has one live token, and I email a link containing the raw token. The response is the same generic message whether or not the account exists.\n\nOn reset, I consume the token with GETDEL, which reads and deletes atomically, so two concurrent attempts cannot both succeed. Then I update the password hash and invalidate every session of that user.\n\nThe raw token exists only in the email and the URL, Redis holds a hash, so reading Redis does not give usable links. Issuing a new token revokes the previous one because the SET with GET returns the old hash and I delete its key.`,
          keyPoints: [
            'Raw token only in the email; Redis stores SHA-256',
            'GETDEL consumes atomically; single use',
            'One live token per user; new issue revokes the old',
            'Same generic response; success kills all sessions',
          ],
        },
        {
          id: 'aov-flow-reset-logout-2',
          kind: 'oneword',
          bridge: 'Name the command.',
          interviewer: 'Which Redis command, added in 6.2, atomically fetches and removes a key and is used here for single-use tokens?',
          accepted: ['GETDEL', 'get del'],
          explanation: 'GETDEL returns the value and deletes the key in one step, which is the Redis-native way to express use once. A GET followed by DEL has a window where two consumers both read the value.',
        },
        {
          id: 'aov-flow-reset-logout-3',
          kind: 'code-bug',
          bridge: 'Here is a hand-rolled version someone proposed instead.',
          interviewer: 'What is wrong with this consume function?',
          code: {
            lang: 'typescript',
            caption: 'A broken alternative to token.service.ts:consumeToken',
            source: `export const consumeToken = async (namespace: string, tokenHash: string): Promise<string | null> => {
  const key = namespace + ":" + tokenHash;
  const userId = await redis.get(key);
  await redis.del(key);
  return userId;
};`,
          },
          bugLines: [3],
          explanation: 'GET and DEL are two round trips. Two concurrent consumers can both GET the user id before either deletes, so both succeed and a reset link works twice. GETDEL does the read and delete as one atomic command.',
          fixedSource: `return redis.getdel(key);`,
        },
        {
          id: 'aov-flow-reset-logout-4',
          kind: 'open',
          bridge: 'You said the response is the same either way. Is it really?',
          interviewer: 'Is forgot-password really enumeration-resistant? Think about timing.',
          modelAnswer: `The body is identical, but the latency is not. For an unknown email the service returns immediately. For a known one it awaits Redis writes and then the Resend HTTP call. So the oracle my own comment forbids is reopened by timing, and an attacker who measures response times can tell which addresses have accounts.\n\nAlso, the email send failure is swallowed, so the API says a link has been sent even if it was not.\n\nThe fix is to take the work off the request path: enqueue the email and return before doing it, so both branches return in about the same time. That is one of the reasons the roadmap wants a job queue, an SQS worker. It also removes the swallowed failure, since a queue can retry and dead-letter. Cheaper stopgaps are a constant minimum response time or running the same Redis work for unknown emails.`,
          keyPoints: [
            'Identical body but different latency re-opens the oracle',
            'Email failure is swallowed, so the message can be false',
            'Fix: queue the email and return immediately',
            'Stopgap: constant minimum response time',
          ],
        },
        {
          id: 'aov-flow-reset-logout-5',
          kind: 'open',
          bridge: 'Now revocation. JWTs cannot be revoked.',
          interviewer: 'How can logout and log out everywhere work with JWTs? What exactly happens to a stolen access token?',
          modelAnswer: `Pure stateless JWTs cannot be revoked before they expire. I keep JWTs for signature and claims but add a server-side allowlist: the Redis session must exist on every request. So logout deletes that session and removes it from the per-user set. After that a stolen access token fails on the next request with session not found, even though its signature and expiry are fine.\n\nLog out everywhere lists the user's session ids and deletes each. Change password kills every session except the current one so the current device stays signed in, reset password and account deletion kill them all. Revoking one device returns 404 if the session is not yours, so it does not leak existence.\n\nThe client also clears the whole query cache on logout, regardless of the network call result, so the next person on a shared browser does not see cached workspace data. The trade-off is that I touch Redis on every request.`,
          keyPoints: [
            'Session in Redis is an allowlist checked every request',
            'Logout, logout-all, change-password, reset and delete all delete sessions',
            'Revoke-one returns 404 for sessions you do not own',
            'Client clears the query cache on logout',
          ],
        },
      ],
      takeaway: 'Single use is GETDEL, revocation is a Redis delete, and enumeration resistance has to cover timing, not just the response body.',
    },
    {
      id: 'aov-flow-deploy',
      title: 'Flows 8 to 10: backend deploy, frontend deploy and the ECS task lifecycle',
      level: 'core',
      setup: 'The interviewer moves from request flows to delivery flows and asks what happens between a merge and a healthy task, then what happens when that task is stopped.',
      steps: [
        {
          id: 'aov-flow-deploy-1',
          kind: 'open',
          interviewer: 'A backend change merges to main. What happens until it is serving traffic?',
          modelAnswer: `The deploy workflow first re-runs lint, build and the coverage-gated tests in its own verify job, because branch protection alone is not a guarantee. The deploy job is bound to a GitHub Environment called production, and it assumes an AWS role through OIDC, so there are no static keys.\n\nIt builds an image tagged with the commit SHA and pushes only that tag, then polls the ECR scan result, and fails on a non-complete scan or any critical finding. Only then does it promote latest. It runs the migration as a one-off Fargate task using the service's own task definition with a command override, and the exit code must be zero. Then it forces a new deployment and waits for the service to be stable. ECS starts new tasks, waits for ALB health, drains the old ones, and the circuit breaker can roll back.\n\nThe approval gate is only real if required reviewers are configured in GitHub, which I cannot verify from the repo.`,
          keyPoints: [
            'Own verify job; OIDC role; production environment',
            'Push SHA tag, scan, then promote latest',
            'Migration as a one-off task; exit code gates the deploy',
            'Force new deployment, wait for stable; circuit breaker may roll back',
          ],
        },
        {
          id: 'aov-flow-deploy-2',
          kind: 'mcq',
          bridge: 'You pushed only the SHA tag first.',
          interviewer: 'Why must latest only move after the scan passes?',
          options: [
            { text: 'ECR refuses to scan an image tagged latest.', why: 'ECR scans images regardless of the tag. The reason is operational.' },
            { text: 'The task definition runs latest and autoscaling can launch tasks from it at any moment, so latest must never point at an unscanned image.', why: 'Correct. Tags are mutable in the only environment, which is the other reason for the SHA-first ordering.' },
            { text: 'Latest is required to be the last tag pushed by Docker.', why: 'No such rule; it is a workflow design choice.' },
            { text: 'It saves one image build.', why: 'The image is built once; ordering only changes when the tag moves.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-flow-deploy-3',
          kind: 'open',
          bridge: 'Frontend now. The order of uploads looked deliberate.',
          interviewer: 'Why does the frontend deploy upload hashed assets first, never delete them, and put index.html last?',
          modelAnswer: `Vite emits content-hashed filenames, so the assets folder can be cached for a year as immutable. I upload those first and never delete old ones, because a user with an open tab has an index.html that still references the old chunk names and will lazy-load them later. Deleting them would give that tab broken chunk errors.\n\nThen the unhashed public files with a one-hour cache, and index.html last with no-cache, so the switch to the new version is effectively atomic from the browser's point of view: until the new index.html lands, everyone is on the old consistent set, and after it, on the new one. Then I invalidate CloudFront.\n\nOne constraint: the API base URL is inlined at build time, so the same artefact cannot be promoted between environments. That is fine with one environment, but a second would need its own build.`,
          keyPoints: [
            'Hashed assets immutable and never deleted; open tabs still lazy-load old chunks',
            'index.html last with no-cache',
            'CloudFront invalidation after the sync',
            'VITE_API_BASE_URL baked at build time; no artefact promotion',
          ],
          code: {
            lang: 'bash',
            caption: '.github/workflows/deploy-frontend.yml:105-118',
            source: `aws s3 sync dist/assets s3://$S3_BUCKET/assets \\
  --cache-control "public, max-age=31536000, immutable"
aws s3 sync dist/ s3://$S3_BUCKET/ \\
  --exclude "assets/*" --exclude "*.html" \\
  --cache-control "public, max-age=3600"
aws s3 sync dist/ s3://$S3_BUCKET/ \\
  --exclude "*" --include "*.html" \\
  --cache-control "no-cache"`,
          },
        },
        {
          id: 'aov-flow-deploy-4',
          kind: 'code-fill',
          bridge: 'What stops a deploy of a broken image from taking the service down?',
          interviewer: 'Complete the ECS deployment circuit breaker block.',
          lang: 'hcl',
          template: `deployment_circuit_breaker {
  enable   = true
  ___ = true
}`,
          blanks: [['rollback']],
          explanation: 'With rollback true, ECS automatically rolls back a deployment whose tasks repeatedly fail to become healthy. Combined with the boot guard that exits on CHANGE_ME secrets, a missing secret is caught by the circuit breaker and not by a human.',
        },
        {
          id: 'aov-flow-deploy-5',
          kind: 'open',
          bridge: 'Now the task itself, start to stop.',
          interviewer: 'Describe the life of one Fargate task, and the trade-off in your health check.',
          modelAnswer: `ECS pulls the image, injects the SSM secrets as environment variables and runs node as a non-root user. First the production config guard runs, and failure is exit one. Then a Postgres select one, and failure is exit one. Redis is deliberately not a boot gate, because the client retries and its error handler only logs. Then it listens, the container health check starts after a sixty-second start period, and the ALB marks the target healthy after two consecutive 200s at thirty-second intervals.\n\nOn deploy or scale-in the ALB deregisters with a thirty-second delay, ECS sends SIGTERM, and my handler stops accepting, drains, closes the pool and Redis and exits zero, with a ten-second force-exit timer as a backstop.\n\nThe trade-off: /health is a deep check that pings Postgres and Redis. That gives honest signals, but a dependency blip makes every task unhealthy at once, so the ALB may have zero healthy targets and ECS may churn tasks that are not themselves broken. I would split liveness from readiness.`,
          keyPoints: [
            'Boot: config guard, then Postgres check; Redis not a boot gate',
            'Health: ALB 200s at 30 s intervals; container check with 60 s start period',
            'SIGTERM: stop accepting, drain, close pool and Redis, 10 s force exit',
            'Deep health check couples every task to both stores; split liveness and readiness',
          ],
        },
      ],
      takeaway: 'The pipeline has an order for a reason at every step: scan before latest, migrate before rollout, index.html last, drain before exit.',
    },
    {
      id: 'aov-story',
      title: 'The project story and why you migrated off MongoDB',
      level: 'warmup',
      setup: 'The interviewer wants motivation and chronology: why you built it, what changed along the way and what you learned. They will probe the Mongo to Postgres decision hardest.',
      steps: [
        {
          id: 'aov-story-1',
          kind: 'open',
          interviewer: 'Why did you build this project, and how did it evolve?',
          modelAnswer: `I wanted a system small enough to hold in my head but real enough to hit the problems that matter: multi-tenant authorisation, session security, a relational data model and a deploy pipeline I would trust. I treated it as a vehicle for depth, not a product race.\n\nIt went through phases. First a product skeleton on Express, TypeScript and MongoDB with JWT auth, workspaces, projects, tasks and a React app. Then a learning-driven phase: a docs curriculum and PLAN.md, an independently audited, ranked list of production-readiness findings. Then the migration from MongoDB to Postgres and Redis, in phases from Docker Compose through schema design to cutover, with the stated goal of a properly indexed data layer and no change in framework or architecture. Then a hardening sprint: infra wired for the new stores, tokens kept out of logs, a boot guard, restored unique constraints, gated deploys and contract tests.\n\nThe thing I am proudest of is not a feature. It is that the system fails safe.`,
          keyPoints: [
            'Motivation: depth on multi-tenant auth, sessions, relational data and deploys',
            'Phases: skeleton on Mongo, audit and docs, migration, hardening sprint',
            'Migration goal was a data layer change, not a framework change',
            'Proudest of failing safe, not of any feature',
            '[confirm: how you describe your learning goal and time span in your own words; the source gives phases, not durations]',
          ],
        },
        {
          id: 'aov-story-2',
          kind: 'open',
          bridge: 'Why leave Mongo? Mongo was not wrong.',
          interviewer: 'Why did you migrate from MongoDB to PostgreSQL? Was Mongo the wrong choice?',
          modelAnswer: `No, Mongo is not wrong; for deeply nested aggregates it is fine. The lesson was matching the store to the access patterns, and I could not have articulated that without building it on Mongo first.\n\nMy domain is relational. A task references a project, a workspace and an assignee; a membership joins users to workspaces with a role; deleting a workspace should remove everything under it atomically. In Mongo I was doing populate chains, which are extra round trips stitched together in application memory, and manual cascade deletes inside transactions. In Postgres that is a join and ON DELETE CASCADE.\n\nI also wanted real constraints: unique membership per user and workspace, enums the database enforces, and composite indexes shaped to the queries. The analytics aggregation became one count with a FILTER clause. And I did it in phases with the Mongo app still working until cutover.\n\nWhat I lost, through my own mistake, was constraints: the first port dropped three unique indexes.`,
          keyPoints: [
            'Relational domain: joins and cascades replace populate and manual deletes',
            'Real constraints, enums and composite indexes',
            'Analytics $facet became one count FILTER query',
            'Phased with the old app working until cutover',
            'Honest cost: the port lost three unique constraints',
          ],
        },
        {
          id: 'aov-story-3',
          kind: 'mcq',
          bridge: 'You said no framework change. Check yourself.',
          interviewer: 'What was the stated goal of the migration plan?',
          options: [
            { text: 'A rewrite into microservices with an event bus.', why: 'Opposite: it stayed Express with the same routes, controllers, services shape.' },
            { text: 'A scalable, properly indexed data layer, not a framework or architecture change.', why: 'Correct. It explicitly added no repository interfaces, no dependency injection and no composition root.' },
            { text: 'Moving the SPA to server-side rendering.', why: 'The client was not part of the migration; SSR is not needed for an authenticated app.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-story-4',
          kind: 'oneword',
          bridge: 'How did you gain confidence in the port?',
          interviewer: 'Which library do the backend tests use to start real Postgres and Redis containers?',
          accepted: ['testcontainers', 'test containers'],
          explanation: 'Testcontainers starts real postgres:16 and redis:7 in global setup, runs the real migrations and seeds roles, so tests exercise real constraints, transactions, GETDEL and the Lua script instead of mocks that agree with your assumptions.',
        },
        {
          id: 'aov-story-5',
          kind: 'open',
          bridge: 'Hindsight question.',
          interviewer: 'If you started again, what would you do differently?',
          modelAnswer: `Five things. First, decide the domain topology up front: an app and an api subdomain under one registrable domain with a real certificate, so cookies, CORS and OAuth behave. Second, start on Postgres; the migration taught me a lot but cost weeks. Third, put permission enforcement in route-level middleware, with a test that every route declares one, instead of per-controller calls. Fourth, move side effects like email behind a queue early; the timing leak and the swallowed email errors are symptoms. Fifth, build the second environment and the observability stack before adding features, because a staging is far cheaper than wondering whether a change is safe.\n\nI would also share types between server and client so the permission map and response contracts cannot drift.\n\nWhat I would keep: layered structure with plain-function services, Testcontainers tests, fail-fast config, OIDC in CI and scan before latest.`,
          keyPoints: [
            'Domain topology first, real cert',
            'Start on Postgres',
            'Route-level permission middleware plus a route-enumeration test',
            'Queue side effects; second environment and observability early',
            'Keeps: plain services, Testcontainers, fail-fast config, OIDC, scan-before-latest',
          ],
        },
      ],
      takeaway: 'Tell the story as phases, each with a decision and a lesson, and own the mistake inside the migration.',
    },
    {
      id: 'aov-ownership',
      title: 'Ownership, AI assistance and "is this just boilerplate"',
      level: 'core',
      setup: 'The interviewer is skeptical that a solo project can be this thorough. They ask who did what, whether an AI wrote it, and why you rolled your own auth.',
      steps: [
        {
          id: 'aov-ownership-1',
          kind: 'open',
          interviewer: 'What was your actual ownership here? Who reviewed your code?',
          modelAnswer: `I built it end to end as one engineer: schema, API, auth design, frontend, Terraform, pipelines and tests. Review is the honest limitation. There was no teammate; my reviews were a fresh-context review of my own changes and the PLAN.md audit, and CODEOWNERS names one owner for the whole repo.\n\nThat is a bus-factor and review-quality risk, and PLAN.md lists it as low severity. In a team I would require a second approver on infra and the workflows folder, which CODEOWNERS already marks as high blast radius.\n\nI would also not claim real users or traffic. It is deployed to one AWS environment named dev, which de facto is production, and the load-test README says not to quote its numbers as capacity.`,
          keyPoints: [
            'Sole engineer across schema, API, auth, frontend, infra, pipelines, tests',
            'No human reviewer; CODEOWNERS has one owner',
            'Would require a second approver on infra and workflows in a team',
            'No claim of users or traffic',
            '[confirm: whether anyone else reviewed or contributed; the source says one engineer]',
          ],
        },
        {
          id: 'aov-ownership-2',
          kind: 'open',
          bridge: 'Fair. But it reads polished.',
          interviewer: 'Why should I believe any of this is not just AI-generated boilerplate?',
          modelAnswer: `Fair challenge, and the answer is in the specifics and the scars. I can point at decisions that came from things going wrong: the lost unique constraints and the migration that repairs them, the log redaction after I realised headers were going to CloudWatch, the CHANGE_ME placeholder and boot guard after a missing variable pointed production at localhost, and scan before latest after I reasoned about autoscaling pulling latest mid-deploy.\n\nI can also tell you where the code is wrong today: the cookie topology, the rollback workflow, the timing leak on forgot-password, the unused ADD_MEMBER permission. Boilerplate does not come with an honest list of its own bugs.\n\nSome commits were co-authored with an AI assistant, and the trailers say so. I treated its output like a junior's pull request: reviewed in a fresh context and verified by tests. And I would let you pick any line, so let me defend one.`,
          keyPoints: [
            'Evidence is the failure-driven decisions and the honest list of current bugs',
            'States plainly that some commits were co-authored with an AI assistant',
            'Treated output as a junior PR: fresh-context review plus tests',
            'Invites the interviewer to pick a line',
          ],
        },
        {
          id: 'aov-ownership-3',
          kind: 'mcq',
          bridge: 'Let me see how you phrase AI use.',
          interviewer: 'Which is the best answer to "did an AI write this?"',
          options: [
            { text: 'No, I wrote every line myself.', why: 'The commit trailers show AI co-authorship on some commits, so this would be false and easy to disprove.' },
            { text: 'Some commits were co-authored with an AI assistant; I reviewed its output like a junior pull request, in a fresh context, and verified it with tests, and I can defend any line.', why: 'Correct. It is honest, states the review process and moves the conversation to code you understand.' },
            { text: 'AI tools are not relevant to engineering quality.', why: 'Dismissive and evasive; it does not answer the question.' },
            { text: 'The AI did the hard parts and I did the typing.', why: 'False modesty and it undermines the claim of understanding; the design decisions here came from failures you can describe.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-ownership-4',
          kind: 'open',
          bridge: 'Pick a line and defend it.',
          interviewer: 'Choose one line of the codebase and defend it, including why EXPIRE is inside the script.',
          modelAnswer: `The Lua compare-and-rotate script in the session service. First it checks the isValid field, which returns invalid for a missing or revoked session. Then it compares the stored refresh token hash with the one presented, and a mismatch returns reused, which is different from invalid because reuse is the theft signal and triggers killing the whole session. If they match it sets the new hash and returns rotated.\n\nThe EXPIRE is inside the script so rotation and the TTL refresh are one atomic step. If it were a separate command, a crash between the HSET and the EXPIRE could leave a session that never expires, or expires early.\n\nThe whole script exists because a read then a write races: two requests with the same token could both pass and both get a rotated token, defeating single use.`,
          keyPoints: [
            'invalid versus reused are different outcomes with different consequences',
            'Hash compare happens after the validity check',
            'EXPIRE inside keeps rotation and TTL atomic',
            'Exists to prevent a read-then-write race',
          ],
          code: {
            lang: 'text',
            caption: 'backend/src/services/redis/session.service.ts:63-88 (the Lua body)',
            source: `if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'rotated'`,
          },
        },
        {
          id: 'aov-ownership-5',
          kind: 'open',
          bridge: 'You built auth yourself.',
          interviewer: 'Why not Auth0, Cognito or NextAuth?',
          modelAnswer: `For a product with real users I would seriously consider one; rolling your own auth is a liability. I did it here because understanding the mechanics was a goal, and the design, with rotation and reuse detection, revocable sessions and hashed single-use tokens, is closer to what a good provider does than a naive JWT.\n\nThe cost is that I own every bug: account linking rules, enumeration resistance and token storage. I hardened those and wrote tests, but I have not had an external security review, and the cookie topology shows I can still get the integration wrong.\n\nIf this went to customers I would put Cognito or a similar identity provider in front. The accounts table already models provider identities, so mapping a provider subject into it is a small change. I would keep the workspace RBAC and tenancy scoping, since no provider gives you that domain logic.`,
          keyPoints: [
            'Own auth was a learning goal; would use a provider for real users',
            'Owns every bug; no external security review',
            'accounts table already models provider identities',
            'Would keep RBAC and tenancy scoping',
          ],
        },
      ],
      takeaway: 'Claim exactly what you did, say the AI assistance plainly, and let the failure-driven decisions carry the credibility.',
    },
    {
      id: 'aov-glossary',
      title: 'Glossary: the terms you must say precisely',
      level: 'warmup',
      setup: 'A rapid terminology round. The interviewer uses your own vocabulary and checks that each term means the same thing to you as it does in the repo.',
      steps: [
        {
          id: 'aov-glossary-1',
          kind: 'open',
          interviewer: 'Distinguish a session, an access token and a refresh token in your system.',
          modelAnswer: `The session is a Redis hash at session colon a uuid, with the user id, user agent, IP, a validity flag and the SHA-256 of the current refresh token, with a seven-day TTL. It is the server-side anchor for both tokens and the thing that revocation deletes.\n\nThe access token is an HS256 JWT valid for fifteen minutes carrying the user id and session id. It lives in browser memory and travels in the Authorization header.\n\nThe refresh token is also an HS256 JWT, valid for seven days, in an httpOnly cookie. It is single use: every refresh rotates it, and presenting an already-replaced one is treated as theft and kills the session.\n\nSo the JWTs prove who and which session, and the session says whether that login is still alive.`,
          keyPoints: [
            'Session: Redis hash, 7-day TTL, holds the refresh token hash',
            'Access token: 15 minutes, in memory, bearer header',
            'Refresh token: 7 days, httpOnly cookie, single use and rotated',
            'Reuse of a rotated token kills the session',
          ],
        },
        {
          id: 'aov-glossary-2',
          kind: 'oneword',
          bridge: 'Quick fire. Which language is the compare-and-rotate script written in?',
          interviewer: 'The atomic refresh step is a script in which language?',
          accepted: ['lua'],
          explanation: 'Redis embeds a Lua interpreter and runs EVAL scripts atomically as a single command, which gives compare-and-swap semantics for the refresh token hash.',
        },
        {
          id: 'aov-glossary-3',
          kind: 'mcq',
          bridge: 'Infra vocabulary.',
          interviewer: 'What is OAC in this architecture?',
          options: [
            { text: 'Origin Access Control: it lets CloudFront read a private S3 bucket while the bucket stays closed to the public.', why: 'Correct. The frontend bucket blocks public access and is versioned; only the distribution can read it.' },
            { text: 'OAuth Authorization Code, the Google flow.', why: 'That is the OAuth authorization-code flow, abbreviated differently. OAC is a CloudFront term.' },
            { text: 'An ALB listener rule for cookies.', why: 'ALB rules are unrelated; the ALB does not front the S3 bucket.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aov-glossary-4',
          kind: 'oneword',
          bridge: 'Migration vocabulary.',
          interviewer: 'What is the name of the schema-change style where old and new code coexist during a rollout, so you add first and remove in a later release?',
          accepted: ['expand contract', 'expand/contract', 'expand and contract', 'expandcontract', 'expand then contract'],
          explanation: 'Expand/contract keeps migrations backward compatible, which matters because old tasks keep serving while the migration task runs. Migration 0003 followed it by only adding indexes after repairing data.',
        },
        {
          id: 'aov-glossary-5',
          kind: 'mcq',
          bridge: 'Last two terms together.',
          interviewer: 'Which pair is correct: capability URL and TOCTOU?',
          options: [
            { text: 'Capability URL: the invite link, where holding the code grants membership. TOCTOU: a check-then-act race, mitigated here by a unique index.', why: 'Correct on both counts.' },
            { text: 'Capability URL: a signed JWT in a link. TOCTOU: a type of XSS.', why: 'The invite code is a random value, not a JWT, and TOCTOU is time-of-check to time-of-use, a race.' },
            { text: 'Capability URL: the public URL of CloudFront. TOCTOU: a TLS setting.', why: 'Neither is right.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Use each term exactly as the repo does, and attach the code or constraint that makes it true.',
    },
    {
      id: 'aov-scaling',
      title: 'Scaling to 100x and the hot paths',
      level: 'deep',
      setup: 'The interviewer asks what breaks first, where your evidence is and how the API scales horizontally. They will notice if you quote a capacity number you do not have.',
      steps: [
        {
          id: 'aov-scaling-1',
          kind: 'open',
          interviewer: 'What breaks first at 100 times the load?',
          modelAnswer: `I would expect the per-request fan-out first, not CPU. Every authenticated request does a Postgres query for the user and a Redis read for the session, and most handlers add two more Postgres queries to resolve the caller's role before the real query. That is four or five round trips of overhead on every request.\n\nNext the Postgres connection ceiling: each task pools up to fifteen connections and autoscaling goes to four tasks, so sixty connections against whatever the external Postgres allows. Then offset pagination and an unescaped ILIKE with a leading wildcard degrade with table size. And the global rate limiter is a Redis increment on every request, so Redis is on the hot path for everything.\n\nMy plan, in order: measure with the pool gauges and request-duration histogram already exported, cache role and user lookups with a short TTL using the unused cacheAside helper, collapse the role resolution into one query, then PgBouncer or a read replica, keyset pagination, and a trigram or full-text index.`,
          keyPoints: [
            'Fan-out per request: user, session and two role queries',
            'Connection ceiling: 15 per task times up to 4 tasks',
            'Offset pagination and leading-wildcard ILIKE degrade',
            'Redis on every request via the limiter',
            'Measure first; cacheAside exists but is unused',
          ],
        },
        {
          id: 'aov-scaling-2',
          kind: 'mcq',
          bridge: 'Do the arithmetic for me.',
          interviewer: 'Each task uses a pool of up to 15 Postgres connections and the service scales to 4 tasks. What is the maximum connection count the external Postgres must allow from the API alone?',
          options: [
            { text: '15', why: 'That is one task. Autoscaling runs up to four.' },
            { text: '60', why: 'Correct: 15 times 4. During a rolling deploy the maximum percent of 200 can briefly double the task count, so headroom above 60 matters too.' },
            { text: '19', why: 'Adding the numbers instead of multiplying.' },
            { text: '4', why: 'That is the task count, not the connections.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-scaling-3',
          kind: 'open',
          bridge: 'You said measure. What have you measured?',
          interviewer: 'Where is your evidence for any of this?',
          modelAnswer: `I have a k6 suite in the backend load-test folder, and its README records p95 results that flipped between two to three seconds and fifty to a hundred milliseconds with no code change. I took that as evidence that a single-machine run is noise-dominated. So I have a tool and a method, not a capacity number, and I would not quote one.\n\nWhat I would do first is run it against a production-like staging with Postgres sized realistically, and read the pool waiting count and the per-route duration histogram before changing anything. The earliest warning sign of pool exhaustion is the waiting count staying above zero.\n\nThe metrics endpoint exists but no scraper is deployed in this repo, so today the evidence would come from a run I do on purpose, not from continuous monitoring. That is itself a gap.`,
          keyPoints: [
            'k6 suite exists; README itself says results are noise-dominated',
            'No capacity claim',
            'Pool waiting count and route histogram are the first signals',
            'No scraper deployed, so no continuous evidence',
          ],
        },
        {
          id: 'aov-scaling-4',
          kind: 'oneword',
          bridge: 'Horizontal scaling.',
          interviewer: 'Which store holds sessions and rate-limit counters, which is why the API tasks themselves are stateless and can be added freely?',
          accepted: ['redis'],
          explanation: 'Because sessions, single-use tokens and the limiter counters live in Redis and not in task memory, any task can serve any request. That was a deliberate reason for moving rate limiting to a Redis store. A future WebSocket layer would need a Redis adapter.',
        },
        {
          id: 'aov-scaling-5',
          kind: 'open',
          bridge: 'And Redis itself.',
          interviewer: 'Redis is a hard dependency of every request. Can you make it non-fatal, and what happens if it restarts empty?',
          modelAnswer: `Partly. Setting passOnStoreError on the limiters makes them fail open, since express-rate-limit fails closed by default. Sessions cannot fail open without losing revocation, so a missing session store should be a clear 503, and that part is a deliberate availability trade.\n\nIf Redis restarts empty, everyone is logged out and outstanding reset links die. That is acceptable for sessions but I should say so, because persistence is not configured in this repo: Redis is external. I would use a managed, replicated Redis, which is the roadmap step.\n\nOne more coupling: the deep health check pings Redis, so a blip can mark every task unhealthy at once. Splitting liveness from readiness would stop ECS from replacing tasks that are not themselves broken.`,
          keyPoints: [
            'passOnStoreError for limiters; sessions cannot fail open',
            'Empty restart logs everyone out and kills reset links',
            'Persistence not configured here; managed replicated Redis is the next step',
            'Deep health check couples task health to Redis',
          ],
        },
      ],
      takeaway: 'Quote the arithmetic and the plan, not a throughput number. The honest answer is a tool, a method and a ranked list of suspects.',
    },
    {
      id: 'aov-weakspots',
      title: 'Weak spots and gaps, ranked',
      level: 'deep',
      setup: 'You are asked to name the weakest parts yourself. Naming them first is the strength: the interviewer will probe the ranked list and the evidence behind each item.',
      steps: [
        {
          id: 'aov-weakspots-1',
          kind: 'open',
          interviewer: 'What is the weakest part of the system? Rank your top three.',
          modelAnswer: `I would rank the cookie model first. In the deployed topology the app and API are on different registrable domains, but the refresh cookie is SameSite Lax, and browsers do not send Lax cookies on cross-site XHR. I would expect silent refresh to fail in production even though it works on localhost. Two sources of truth for the cookie domain make it worse.\n\nSecond, Redis as a hard dependency of every request: the limiters fail closed by default and sessions are in Redis, so an outage is a full API outage, and the deep health check couples every task to both stores. Third, the single environment, which is production, so every rail guarded by environment equals prod is dead code, and ECR tags are mutable.\n\nNone needs a rewrite; they are bounded fixes, and all are written down in PLAN.md and my interview guide rather than hidden. I would also say the rollback workflow likely does not switch images, and I have only read it, not run it.`,
          keyPoints: [
            '1: cross-site Lax refresh cookie plus conflicting COOKIE_DOMAIN sources',
            '2: Redis hard dependency, fail-closed limiters, deep health check',
            '3: single environment, mutable ECR tags, dead prod-only rails',
            'Bounded fixes, all documented',
          ],
        },
        {
          id: 'aov-weakspots-2',
          kind: 'mcq',
          bridge: 'Which did you rank first and what is the fix?',
          interviewer: 'What is the clean fix for the cookie issue?',
          options: [
            { text: 'Set SameSite=None on the refresh cookie and nothing else.', why: 'That would work without a domain but reopens CSRF on cookie-authenticated endpoints.' },
            { text: 'Put the app and API under one registrable domain (app and api subdomains), set COOKIE_DOMAIN to the parent, keep Lax, and verify in a browser.', why: 'Correct. It also removes the CORS preflight tax, and it needs a real domain and certificate first.' },
            { text: 'Store the refresh token in localStorage instead.', why: 'That removes httpOnly protection and exposes the long-lived token to any XSS.' },
            { text: 'Disable CORS credentials.', why: 'Then the cookie would not be sent at all.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-weakspots-3',
          kind: 'code-bug',
          bridge: 'Number 13 on your list is a small check with a large consequence.',
          interviewer: 'Here is how error detail is gated. Which line is the weakness?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/middlewares/errorHandles.middleware.ts:69-73',
            source: `const message =
  error instanceof Error ? error.message : "Unknown error occurred";
res.status(HTTPSTATUS.INTERNAL_SERVER_ERROR).json({
  message: "Internal Server Error",
  error: config.NODE_ENV !== "production" ? message : "Unknown error occurred",
});`,
          },
          bugLines: [5],
          explanation: 'The gate is exclusion: anything that is not exactly the string production leaks error.message. A staging value, a typo, or the tfvars example default of development all expose internals. Validate NODE_ENV against an allow-list instead.',
          fixedSource: `error: config.NODE_ENV === "production" ? "Unknown error occurred" : message,`,
        },
        {
          id: 'aov-weakspots-4',
          kind: 'open',
          bridge: 'Back to health checks.',
          interviewer: 'Your health endpoint pings Postgres and Redis. Is that good or bad?',
          modelAnswer: `Both. It is honest: the ALB and ECS get a signal that reflects whether the task can actually do its job, and I round-trip both stores in parallel and return 503 degraded if either fails.\n\nThe problem is coupling. A Redis or Postgres blip makes every task unhealthy at once, so the ALB may have no healthy targets and the container health check, three retries after a start period, may start replacing tasks that are not themselves broken. A dependency blip becomes task churn.\n\nThe refinement is separate liveness and readiness: liveness is the process answering, which drives replacement, and readiness is dependencies reachable, which only controls routing. I would also keep the health route cheap, since it skips the global rate limiter so it is a mild amplification path against both stores.`,
          keyPoints: [
            'Deep check gives honest signals',
            'Coupling makes a dependency blip mark every task unhealthy',
            'Fix: split liveness and readiness',
            'Health route skips the limiter, so keep it cheap',
          ],
        },
        {
          id: 'aov-weakspots-5',
          kind: 'open',
          bridge: 'You have one week. What do you fix first?',
          interviewer: 'Given a week, which gaps do you close and in what order?',
          modelAnswer: `First, verify rather than fix: load the deployed app, sign in, reload and watch whether refresh carries the cookie. Everything about the cookie ranking is an expectation until I do that, and it takes ten minutes. Then I would drill the rollback workflow, because a rollback that does not roll back is worst discovered during an incident, and the fix is to capture the new task definition revision and pass it to update-service.\n\nThen the cheap, high-value code fixes: catch 23505 on register, hash before opening the transaction, enforce ADD_MEMBER and stop returning the invite code to plain members, and derive session TTL and cookie max age from config instead of the hard-coded seven days.\n\nLast, docs and dead config: remove FRONTEND_GOOGLE_CALLBACK_URL, fix the tfvars example, and update every doc still describing Mongo. The domain and certificate, a second environment and a managed Redis are bigger and I would plan them, not squeeze them into a week.`,
          keyPoints: [
            'Verify the cookie first; it is an unobserved expectation',
            'Drill and fix the rollback workflow',
            'Small code fixes: 23505, hash before BEGIN, ADD_MEMBER, TTL from config',
            'Docs and dead config cleanup; plan the domain, second environment and managed Redis',
          ],
        },
      ],
      takeaway: 'A ranked list with evidence and a fix for each is stronger than a claim of no weaknesses, and verification comes before repair for anything you only expect.',
    },
    {
      id: 'aov-debug-unique',
      title: 'Debug: duplicate task codes and double-linked logins after the Postgres port',
      level: 'deep',
      setup: 'After the Mongo to Postgres port, duplicate task codes appear and a Google login links twice to one person. Nothing throws. You must find why the database allowed it and ship a safe repair.',
      steps: [
        {
          id: 'aov-debug-unique-1',
          kind: 'open',
          interviewer: 'Two tasks in different projects have the same task code, and one person has two Google account rows. No errors in the logs. How do you debug it?',
          modelAnswer: `I start from the invariant, not the symptom. Task codes, invite codes and a provider plus provider id pair are supposed to be unique, so the first question is whether the database enforces that. I diff the schema file and the generated migrations for unique indexes, not just columns, and I query the live table for duplicates with a group by and having count greater than one.\n\nThat is what I found: when I hand-ported the schema to Drizzle I omitted unique on invite code, task code and the provider pair. Task codes were three hex characters at the time, only 4096 values, so duplicates were certain, and Google logins could double-link because nothing rejected the second row.\n\nThe root cause is a port that copied columns without diffing constraints. The fix has three parts: widen the codes, repair existing data, then add the unique indexes. I also add a CI step so the schema and migrations cannot silently drift again.`,
          keyPoints: [
            'Debug from the invariant: does the database enforce uniqueness?',
            'Diff constraints and query for duplicates with GROUP BY HAVING',
            'Root cause: hand-ported schema omitted three UNIQUE constraints',
            '3 hex chars gives 4096 values, so collisions were certain',
          ],
        },
        {
          id: 'aov-debug-unique-2',
          kind: 'code-bug',
          bridge: 'Now the repair. A colleague wrote this migration. Will it deploy?',
          interviewer: 'Which line makes this migration fail mid-deploy on production data?',
          code: {
            lang: 'sql',
            caption: 'A broken ordering of backend/src/db/migrations/0003_restore_unique_constraints.sql',
            source: `CREATE UNIQUE INDEX "tasks_task_code_idx" ON "tasks" USING btree ("task_code");
UPDATE "tasks" SET "task_code" = 'task-' || substr(md5("id"::text), 1, 12)
WHERE "task_code" IN (SELECT "task_code" FROM "tasks" GROUP BY "task_code" HAVING count(*) > 1);`,
          },
          bugLines: [1],
          explanation: 'Creating the unique index first fails as soon as duplicate rows exist, which is the exact data the migration is meant to repair. The real file repairs duplicates first, rewriting only the duplicated codes with a deterministic value from md5 of the row id so references keep working, then creates the index.',
          fixedSource: `UPDATE "tasks" SET "task_code" = 'task-' || substr(md5("id"::text), 1, 12)
WHERE "task_code" IN (SELECT "task_code" FROM "tasks" GROUP BY "task_code" HAVING count(*) > 1);
CREATE UNIQUE INDEX "tasks_task_code_idx" ON "tasks" USING btree ("task_code");`,
        },
        {
          id: 'aov-debug-unique-3',
          kind: 'mcq',
          bridge: 'What did the real migration do about the duplicate Google identities?',
          interviewer: 'For duplicated (provider, provider_id) rows in accounts, what does migration 0003 do before creating the unique index?',
          options: [
            { text: 'Nothing; the index creation simply fails and a human fixes it.', why: 'That is what the prelude exists to avoid; failing mid-deploy is the worst time.' },
            { text: 'It deletes the newer duplicates, keeping the oldest link per identity.', why: 'Correct. It also folds mixed-case emails to lowercase where that cannot collide with another account, leaving collisions for a human.' },
            { text: 'It merges the user rows into one.', why: 'It does not merge users; it removes the extra account link rows.' },
            { text: 'It renames the provider column.', why: 'No column is renamed; the unique index is added.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-debug-unique-4',
          kind: 'oneword',
          bridge: 'Name the pattern.',
          interviewer: 'Repairing the data first and tightening the schema second is a form of which migration style, two words with a slash or a hyphen?',
          accepted: ['expand contract', 'expand/contract', 'expand-contract', 'expand then enforce', 'expand/enforce'],
          explanation: 'The source calls it expand then enforce, a cousin of expand/contract: make the change backward compatible, repair data, then enforce. The deploy runs migrations as a one-off task while old tasks still serve, so it must be safe for old code.',
        },
        {
          id: 'aov-debug-unique-5',
          kind: 'open',
          bridge: 'How do you make sure this never happens again?',
          interviewer: 'What did you change in the process so a schema port cannot lose constraints silently?',
          modelAnswer: `Two things. First, a CI step in the pull request workflow that runs drizzle-kit check and then generates a migration named drift-check, and fails if that changes anything in the migrations folder. So a schema change without a migration, or a hand edit that disagrees with the generated SQL, fails the build.\n\nSecond, I changed what I review in a port: a diff of constraints and indexes, not just columns. I also raised the entropy: invite codes are now 128 random bits and task codes are task dash twelve hex characters, 48 bits, and both are unique-indexed so a collision would error rather than silently duplicate.\n\nThe discovery itself was almost accidental: a comment in the schema notes that roles.name uniqueness was caught only because the seed script's onConflictDoNothing needed a real constraint. I would rather find these by test than by luck, so the integration tests run against a real Postgres.`,
          keyPoints: [
            'CI: drizzle-kit check plus a drift-check generate that must not change files',
            'Review constraint diffs, not just columns',
            '128-bit invite codes, 48-bit task codes, unique-indexed',
            'Found partly by luck (roles.name and onConflictDoNothing); tests on a real Postgres now',
          ],
        },
      ],
      takeaway: 'A port needs a diff of constraints, the repair has to run before the index, and CI should fail on drift.',
    },
    {
      id: 'aov-debug-logs',
      title: 'Debug: the logs were a credential store',
      level: 'deep',
      setup: 'While reviewing CloudWatch you notice bearer tokens and cookies in request logs. You must contain it, fix the root cause and prove it stays fixed.',
      steps: [
        {
          id: 'aov-debug-logs-1',
          kind: 'open',
          interviewer: 'You open CloudWatch and see Authorization headers and cookies in the log lines. What do you do?',
          modelAnswer: `First I treat it as a credential exposure, not a logging bug. Anyone with log read access could replay a session, so containment comes before the fix: revoke sessions, since a session delete in Redis kills the access token immediately, and rotate secrets if the signing keys could have been exposed. Sessions are the cheap lever here.\n\nThen root cause. pino-http's default serialisers write full request and response headers, so Authorization, Cookie and Set-Cookie went to CloudWatch. And a second leak: the email fallback logged live password reset URLs.\n\nThe fix is redact paths in the logger for the authorization and cookie request headers and the set-cookie response header, and the email provider now logs only the message type. I also stopped trusting arbitrary x-request-id values, which allowed log-line forging. Then I test it, because redaction is a security control.`,
          keyPoints: [
            'Treat as a credential exposure: contain first by revoking sessions',
            'Root cause: pino-http default serialisers log full headers',
            'Second leak: reset URLs logged by the email fallback',
            'Fix: redact paths; email logs only the type; validate x-request-id',
          ],
        },
        {
          id: 'aov-debug-logs-2',
          kind: 'code-bug',
          bridge: 'Someone sent this fix. Does it work?',
          interviewer: 'The redaction config looks right. Which line does not match anything?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/utils/logger.ts:7-17, with one line broken',
            source: `const REDACT_PATHS = [
  "req.headers.Authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];`,
          },
          bugLines: [2],
          explanation: 'Node lowercases incoming header names, so the logged key is authorization and a capitalised path never matches; the bearer token still goes to CloudWatch. The real path is req.headers.authorization. This is why a test that logs a request and asserts the output is [Redacted] matters more than reading the config.',
          fixedSource: `"req.headers.authorization",`,
        },
        {
          id: 'aov-debug-logs-3',
          kind: 'mcq',
          bridge: 'What does the fix not undo?',
          interviewer: 'After the redaction fix ships, what is still true about the already-written logs?',
          options: [
            { text: 'Nothing: the fix retroactively masks old entries.', why: 'Redaction applies at write time; it does not rewrite existing log events.' },
            { text: 'Old entries may still contain tokens until they expire by retention, so sessions from that window should be treated as exposed and revoked.', why: 'Correct. CloudWatch retention (7 days in the example config) bounds the exposure, and refresh tokens last 7 days, so revoking sessions is the real remediation.' },
            { text: 'The access tokens in them are permanently valid.', why: 'Access tokens last fifteen minutes and also die when their session is deleted.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-debug-logs-4',
          kind: 'oneword',
          bridge: 'One header to remember.',
          interviewer: 'Which response header carries the refresh cookie and must be redacted, alongside authorization and cookie on the request?',
          accepted: ['set-cookie', 'set cookie', 'setcookie'],
          explanation: 'The refresh token is issued in a Set-Cookie response header on login and refresh, so res.headers set-cookie is in the redact list. Cookie is the request-side counterpart that carries it back.',
        },
        {
          id: 'aov-debug-logs-5',
          kind: 'open',
          bridge: 'How do you know it stays fixed?',
          interviewer: 'How do you prove redaction works and keep it working?',
          modelAnswer: `A unit test: the logger factory takes an optional destination stream, so the test builds a logger writing to an in-memory stream, logs a request-shaped object with an authorization header, a cookie and a set-cookie, and asserts the output contains the redaction marker and does not contain the secret strings. There is a logger test file for exactly that.\n\nSecond, I keep the logger JSON everywhere, including development, so what I see locally is what ships to CloudWatch.\n\nThird, a limitation I would name: redaction is a path allow-list, so a new sensitive field in a different place, for example a token in a query string or a body, is not covered automatically. I would add those paths when I add the feature and keep reset tokens out of URLs that get logged. One more gap: every error logs at error severity including routine 4xx, which would be noisy if wired to paging, so I would drop 4xx to warn.`,
          keyPoints: [
            'Test with an in-memory destination and assert [Redacted] and absence of secrets',
            'JSON logs in development too',
            'Redaction is path-based; new sensitive fields need new paths',
            '4xx logged at error severity is noisy; use warn',
          ],
        },
      ],
      takeaway: 'Log redaction is a security control: contain first, fix the root, and test with a real captured line, since a case-mismatched path fails silently.',
    },
    {
      id: 'aov-debug-localhost',
      title: 'Debug: production booted pointing at localhost',
      level: 'core',
      setup: 'A production task is running and healthy-looking, but reset emails link to localhost and database calls behave strangely. A missing variable fell back to a development default.',
      steps: [
        {
          id: 'aov-debug-localhost-1',
          kind: 'open',
          interviewer: 'Production is up but reset links point at localhost:5173. How do you find the cause and stop it recurring?',
          modelAnswer: `The symptom says a default won. The config module gives local-development defaults to several variables: the Redis URL defaults to localhost, the frontend URLs default to localhost 5173, and the database URL defaults to an empty string, which makes pg connect to localhost. Those defaults make development need no setup, and in production each one is a silent failure: emails go unsent or link to the wrong place, and the metrics endpoint can be public.\n\nSo the cause is not a bug in one line, it is a class: convenient defaults that are failure modes in production. The fix is to fail fast: a production config guard that runs at boot, refuses to start if required keys are missing or still the placeholder, or if URL values point at localhost, and logs which problems it found before exiting with code one.\n\nThe Terraform side creates the secret parameters as CHANGE_ME so real values never land in state, and the guard treats that as unset.`,
          keyPoints: [
            'Defaults for dev convenience are silent failures in production',
            'Class of bug, not one line; fix is fail-fast at boot',
            'Guard checks required keys, placeholder and localhost',
            'CHANGE_ME keeps real values out of Terraform state',
          ],
        },
        {
          id: 'aov-debug-localhost-2',
          kind: 'code-bug',
          bridge: 'Here is the guard entry point. It shipped and the problem persisted.',
          interviewer: 'Which line makes the guard useless in production?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/config/production-config.ts:25-43, with one line broken',
            source: `export const findProductionConfigProblems = (env: NodeJS.ProcessEnv): string[] => {
  if (env.NODE_ENV === "production") {
    return [];
  }
  const missing = REQUIRED_IN_PRODUCTION.filter((key) => !env[key] || env[key] === PLACEHOLDER).map((key) => key + " is not set");
  return missing;
};`,
          },
          bugLines: [2],
          explanation: 'The condition is inverted: it returns no problems exactly when NODE_ENV is production, and runs the checks in development. The real code returns early when NODE_ENV is not production. The two-sided nature of the guard is why a unit test per environment value is essential.',
          fixedSource: `if (env.NODE_ENV !== "production") {`,
        },
        {
          id: 'aov-debug-localhost-3',
          kind: 'code-fill',
          bridge: 'And the placeholder bridge to Terraform.',
          interviewer: 'Fill in the placeholder value Terraform writes for secrets whose real value is set out of band, and the regex test target.',
          lang: 'typescript',
          template: `const PLACEHOLDER = "___";
const LOCALHOST = /\\/\\/(localhost|127\\.0\\.0\\.1)([:/]|$)/;
const local = MUST_NOT_BE_LOCALHOST.filter((key) => LOCALHOST.___(env[key] ?? ""));`,
          blanks: [['CHANGE_ME'], ['test']],
          explanation: 'Terraform creates parameters as CHANGE_ME with ignore_changes on the value, so the real secret never touches state and the guard counts that value as unset. The regex test flags URLs whose host is localhost or 127.0.0.1.',
        },
        {
          id: 'aov-debug-localhost-4',
          kind: 'mcq',
          bridge: 'Related trap in your tfvars example.',
          interviewer: 'Why would copying terraform.tfvars.example unchanged defeat this guard?',
          options: [
            { text: 'The example sets node_env to development, so the guard returns early and the container behaves as development.', why: 'Correct. The variable default is production; the example is the trap, and it also drops cookie Secure, mounts Swagger and leaks 500 detail.' },
            { text: 'The example removes the SSM parameters.', why: 'It does not touch parameters.' },
            { text: 'The guard only runs on Windows.', why: 'No such condition exists.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aov-debug-localhost-5',
          kind: 'open',
          bridge: 'What does a bad config do to a deploy?',
          interviewer: 'The guard exits the process. Isn\'t crashing production worse than running misconfigured?',
          modelAnswer: `It would be if the crash took down running traffic, but it does not, because of how the deploy rolls. The new task fails at boot with exit one and a log line listing which keys are missing, never becomes healthy and never receives traffic, while the old tasks keep serving. With minimum healthy percent at one hundred, ECS starts new tasks first and only stops old ones once the new ones are healthy. The deployment circuit breaker then rolls back after repeated failures.\n\nSo the circuit breaker, not a human, catches a missing secret, and the failure is loud and early instead of a silent misdirection of user emails.\n\nThe same idea applies to the database check: the task runs a select one against Postgres before binding the port, so a task never reports ready if it cannot reach its database. Redis deliberately is not a boot gate, because the client retries and transient blips should not crash the process.`,
          keyPoints: [
            'Failing tasks never get traffic; old tasks keep serving during the rolling deploy',
            'Min healthy 100% means new tasks start first',
            'Circuit breaker rolls back repeated boot failures',
            'Postgres is a boot gate; Redis deliberately is not',
          ],
        },
      ],
      takeaway: 'A convenient default is a production failure mode. Fail fast at boot with a named reason and let the rollout machinery contain it.',
    },
    {
      id: 'aov-debug-cookie',
      title: 'Debug: login works but a reload signs you out (the cross-site refresh cookie)',
      level: 'deep',
      setup: 'In the deployed topology sign-in appears to work, but after a reload the user lands back on the sign-in page. On localhost everything works. The source marks this as unverified in production, so you must debug from browser rules and say what you would observe.',
      steps: [
        {
          id: 'aov-debug-cookie-1',
          kind: 'open',
          interviewer: 'Login works in the deployed app, but a reload bounces the user to sign-in. It works on localhost. Walk me through your hypothesis.',
          modelAnswer: `I would say up front that I have not observed the deployed behaviour, so this is a hypothesis from cookie rules, and I would verify it in the browser.\n\nThe symptom pattern says the access token works, because it comes back in the response body, but the refresh cookie is not reaching the refresh endpoint. After a reload the memory is empty, the first call 401s, the interceptor posts to refresh, and without the cookie that fails and the user is bounced.\n\nWhy: the refresh cookie is set by the API origin with SameSite Lax. The app is on a CloudFront domain and the API on an ALB domain, which are different registrable domains, so cross-site. Browsers do not attach Lax cookies to cross-site fetch or XHR, and Chrome also ignores a Lax cookie set by a cross-site subresource response. On localhost the app and API are the same site because the port is not part of a site, which is why it passes there.\n\nTo confirm: sign in on the deployed app, reload, and read the Network tab for whether the refresh request carried a Cookie header and whether the login response's Set-Cookie was accepted.`,
          keyPoints: [
            'Say it is a hypothesis; deployed behaviour is unobserved',
            'Access token arrives in the body; the cookie is the failing part',
            'Cross-site because CloudFront and ALB are different registrable domains',
            'Localhost is same-site since ports are ignored',
            'Verify in the Network tab',
          ],
        },
        {
          id: 'aov-debug-cookie-2',
          kind: 'mcq',
          bridge: 'Why does localhost pass?',
          interviewer: 'Why does the same code work between localhost:5173 and localhost:8000?',
          options: [
            { text: 'Browsers treat localhost specially and ignore SameSite.', why: 'No special exemption is the explanation; the reason is the definition of a site.' },
            { text: 'A site is scheme plus registrable domain, and the port is not part of it, so those two origins are same-site.', why: 'Correct. They are cross-origin, which is why CORS still applies, but same-site, so a Lax cookie is sent.' },
            { text: 'Vite proxies the API so there is one origin.', why: 'The client uses a configured API base URL; the source does not describe a proxy.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-debug-cookie-3',
          kind: 'code-bug',
          bridge: 'There is a second contradiction hiding in the config.',
          interviewer: 'This deploy script sets the cookie domain for an API served from the ALB. Which line is wrong?',
          code: {
            lang: 'bash',
            caption: 'Modelled on infra/scripts/update-urls.sh:133-134 versus infra/environments/dev/main.tf:97',
            source: `# Terraform: cookie_domain = module.alb.alb_dns_name
GOOGLE_CALLBACK_URL="\${API_PROTOCOL}://\${ALB_DNS}/api/auth/google/callback"
COOKIE_DOMAIN="\${CLOUDFRONT_DOMAIN}"`,
          },
          bugLines: [3],
          explanation: 'The cookie is sent by the API from the ALB origin, and a browser rejects a Set-Cookie whose Domain attribute does not cover the host that sent it, so naming the CloudFront domain is rejected. Terraform sets the ALB name instead, so there are two sources of truth that disagree. The comment in the script even says cross-origin cookies need SameSite=None; Secure, which the code never sets.',
          fixedSource: `COOKIE_DOMAIN="\${ALB_DNS}"`,
        },
        {
          id: 'aov-debug-cookie-4',
          kind: 'open',
          bridge: 'Fix it.',
          interviewer: 'What are your options to fix it and what does each cost? Is the refresh endpoint CSRF-able?',
          modelAnswer: `The clean fix is one registrable domain for both: app dot example and api dot example, with COOKIE_DOMAIN set to the parent. Then Lax is correct and safe, and the CORS preflight tax mostly disappears. It needs a real domain and certificate, which PLAN.md already lists as a prerequisite, so I deferred it.\n\nSecond option: SameSite None with Secure. It works without a shared domain, but it reopens CSRF on the cookie-authenticated endpoints, refresh and logout, so I would need a CSRF defence on top.\n\nThird: a CloudFront behaviour for the API path with caching disabled and cookies forwarded, so everything is one origin. That is more moving parts.\n\nIs refresh CSRF-able under Lax? No: Lax blocks cross-site POSTs from carrying the cookie, and CORS blocks reading the response. That protection is exactly what the current setting provides, which is why it is a conscious trade, not an oversight. And whichever I pick, I also need one source of truth for the cookie domain.`,
          keyPoints: [
            'Best: shared registrable domain, parent COOKIE_DOMAIN, keep Lax',
            'SameSite=None; Secure works but reopens CSRF on refresh and logout',
            'CloudFront no-cache API behaviour is the third option',
            'Lax blocks cross-site POSTs, so refresh is not CSRF-able today',
            'One source of truth for COOKIE_DOMAIN',
          ],
        },
        {
          id: 'aov-debug-cookie-5',
          kind: 'open',
          bridge: 'Last: what is the lesson?',
          interviewer: 'What does this bug teach you about how you design, and how do you phrase it in an interview?',
          modelAnswer: `The lesson is to design the domain topology before choosing SameSite. I picked cookie attributes that are right on localhost and a topology that makes them wrong in production, and the choice of keeping the API off the CDN was reasonable on its own but had a cost I did not follow through.\n\nHow I phrase it: I say it is open, not fixed, and I say I would expect it to fail, not that it does, because I have not observed the deployed behaviour. Then I give the verification step and the fix, and I point at the written record in PLAN.md.\n\nThat also shows a testing gap worth naming: there is no browser end-to-end test and no test of the deployed cookie topology. A Playwright smoke path covering sign in, reload and refresh against a staging with the real domain shape would have caught it.`,
          keyPoints: [
            'Decide the domain topology before SameSite',
            'Say open, not fixed; expect, not does',
            'Gap: no browser E2E and no test of the deployed cookie topology',
            'Playwright smoke path against a production-shaped staging',
          ],
        },
      ],
      takeaway: 'A cookie that works on localhost proves nothing about a cross-site deployment. Present it as an unverified expectation with a verification step and a fix.',
    },
    {
      id: 'aov-debug-rollback',
      title: 'Debug: the rollback workflow that never deploys the old image',
      level: 'deep',
      setup: 'An incident is hypothetically underway. Someone triggers the manual rollback workflow with an earlier commit SHA, it goes green, and the service is still running the bad version. This is a read-from-the-workflow finding, not something you have run.',
      steps: [
        {
          id: 'aov-debug-rollback-1',
          kind: 'open',
          interviewer: 'The rollback workflow succeeded but the service still runs the bad version. What is your hypothesis?',
          modelAnswer: `First I must be honest that I read this from the workflow and have not executed it, so it is an expectation. The workflow takes the current task definition, rewrites the container image to the chosen SHA, and registers it as a new revision. Then it calls update-service with force new deployment but does not pass the task definition, and it does not capture the new revision ARN.\n\nA forced deployment with no other change redeploys the service's current revision, which is the bad one. So the new revision sits registered but unused, and the workflow still waits for stability and goes green, because a service restarting the same revision is stable.\n\nSo green means the service is stable, not that the image changed. I would verify by checking the service's task definition revision before and after, and the running image digest.`,
          keyPoints: [
            'Read from the workflow, not executed: an expectation',
            'Registers a new revision but update-service has no --task-definition',
            'Force-new-deployment redeploys the current revision',
            'Green means stable, not rolled back',
          ],
        },
        {
          id: 'aov-debug-rollback-2',
          kind: 'code-bug',
          bridge: 'Here is the relevant block.',
          interviewer: 'Which line is the problem?',
          code: {
            lang: 'bash',
            caption: '.github/workflows/rollback.yml:100-105 (abridged)',
            source: `aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service \\
  --cluster $ECS_CLUSTER \\
  --service $ECS_SERVICE \\
  --force-new-deployment`,
          },
          bugLines: [5],
          explanation: 'The update-service call has no --task-definition, so the new revision from the previous command is never selected. Capture the revision ARN from the register output and pass it to update-service. The registered revision is created and then ignored.',
          fixedSource: `NEW_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service --cluster $ECS_CLUSTER --service $ECS_SERVICE --task-definition "$NEW_ARN" --force-new-deployment`,
        },
        {
          id: 'aov-debug-rollback-3',
          kind: 'mcq',
          bridge: 'There is a subtlety in how the normal deploy pins images.',
          interviewer: 'The task definition runs the latest tag and ignores container definition changes in Terraform. What is a safer rollback path given that?',
          options: [
            { text: 'Delete the ECR repository and rebuild.', why: 'Destructive and slow; it loses the SHA-tagged images you want to roll back to.' },
            { text: 'Pass the new revision ARN to update-service, or re-push the previous SHA image as latest and force a new deployment.', why: 'Correct. Either makes the service actually run the old image. Re-pushing latest also needs the old image to have passed the scan, which it did when first deployed.' },
            { text: 'Wait for the circuit breaker to roll back.', why: 'The circuit breaker only reacts to failing deployments; a bad but healthy release would not trigger it.' },
            { text: 'Scale the service to zero and back.', why: 'That restarts the same revision and image.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aov-debug-rollback-4',
          kind: 'open',
          bridge: 'How do you make sure you can trust it next time?',
          interviewer: 'How would you test a rollback before an incident, and what else about the delivery pipeline is unverified?',
          modelAnswer: `I would run a drill in a safe moment: deploy a trivially different build, trigger rollback to the previous SHA, then assert on the service's task definition revision and the running image digest, not on the workflow's green tick. If I had a second environment I would do it there first, and I do not, which is its own finding: the single environment is production.\n\nOther unverified parts: the production environment's approval gate depends on required reviewers configured in GitHub settings, which I cannot see from the repo, so I would check Settings, Environments, production and then trigger a deploy and watch it wait. Also one IAM role is shared across plan, apply, deploy and rollback, which PLAN.md flags as high severity, and third-party actions are not pinned to SHAs.\n\nI keep these as stated expectations in my interview guide and would never claim the rollback works until a drill has proved it.`,
          keyPoints: [
            'Drill a rollback and assert on revision and image digest, not the green tick',
            'No second environment to rehearse in',
            'Approval gate depends on GitHub settings invisible in the repo',
            'Shared IAM role and unpinned actions are tracked gaps',
          ],
        },
      ],
      takeaway: 'A green pipeline run proves the steps ran, not that the outcome happened. Assert on the running revision and image, and say expect for what you only read.',
    },
  ],
}
