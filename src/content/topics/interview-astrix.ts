import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'interview-astrix',
  number: 82,
  title: 'AstriX: architecture, then interview questions',
  tier: 'Interview',
  emoji: '⭐',
  blurb: 'Your task-management platform: read the architecture end to end first (API, auth, data, frontend, AWS, CI, trade-offs, code), then drill every question and follow-up.',
  chains: [
    {
      id: 'iax-explain-project',
      title: 'Explain it end to end: what AstriX is, its parts and how a request flows',
      level: 'core',
      setup: 'The classic opener: walk me through the whole project. The interviewer wants purpose, components, one request traced for real, where state lives, and what fails. This chain teaches the system from the top, so read it first.',
      steps: [
        {
          id: 'iax-explain-project-1',
          kind: 'open',
          interviewer: 'Explain the project to me end to end: what it does, the components, and how a request flows through it.',
          modelAnswer: `AstriX is a Jira-style task manager for teams. A person signs up, automatically gets a workspace, creates projects in it and tasks in projects, and invites others with a link. What each person can do depends on their role in that workspace: owner, admin or member.\n\nThere are four parts. A React single-page app, served from S3 behind CloudFront. An Express and TypeScript API, running as containers on ECS Fargate behind a load balancer. Postgres for durable data, through Drizzle. And Redis for sessions, one-time tokens and rate-limit counters.`,
          keyPoints: [
            'Purpose and users first: workspaces, projects, tasks, roles',
            'Four components: React SPA on S3 and CloudFront; Express API on Fargate behind an ALB; Postgres; Redis',
            'Trace one request: bearer JWT, authenticate (user plus session), Zod, role lookup, permission guard, scoped insert',
            'Where state lives, then what fails: Redis is a hard dependency',
            'Stop around 90 seconds; offer to trace login next',
          ],
          extra: "If pushed: Take creating a task. The browser sends a POST with a bearer access token. The authenticate middleware verifies the JWT, loads the user from Postgres and the session from Redis. The controller validates the body with Zod, looks up my role in that workspace, checks I have the create-task permission, then the service inserts the row scoped to that workspace and returns it. State: data in Postgres, sessions in Redis, the access token only in browser memory. If Redis is down the API is down, which is my biggest design weakness. Delivery path in one line: GitHub Actions verifies and tests, pushes a SHA-tagged image, waits for the ECR scan, promotes latest, runs migrations as a one-off task, then rolls the service with a circuit breaker. Postgres and Redis are external managed services, not Terraform-created. One environment named dev exists and it is the only one.",
          pushbacks: [
            { challenge: "That is a lot of boxes for a task tracker. Which of those components did you actually need?", answer: "Postgres and the API I clearly needed. Redis is the debatable one: it holds sessions, one-time tokens and shared rate-limit counters, and I could have kept sessions in Postgres and had one fewer dependency. I chose Redis for expiry and atomic operations, and I accept the cost that it sits on every request." },
          ],
          code: { lang: 'text', caption: 'Component map, as described in the AstriX guide (overview and infra files)', source: `Browser (React SPA, access token in memory)
  |-- GET app --> CloudFront --> private S3 bucket (OAC)
  |-- /api/*  --> ALB (public subnets, HTTPS)
                    --> ECS Fargate tasks (private subnets), one Express container
                          |-- Postgres (Drizzle)   durable data, external managed
                          |-- Redis (ioredis)      sessions, one-time tokens, rate limits
                          |-- Google OAuth, email provider, via NAT gateway
Secrets: SSM SecureString (KMS) -> task definition
CI/CD: GitHub Actions --OIDC--> AWS (ECR, ECS, S3, CloudFront)` },
        },
        {
          id: 'iax-explain-project-2',
          kind: 'open',
          bridge: 'Okay. Trace one specific request in detail: a login, then what happens when the access token expires.',
          interviewer: 'Take a login and then the first request after the access token expires. Trace it step by step.',
          modelAnswer: `Login: the browser posts email and password to the login route. A rate limiter that counts only failures runs first. The service finds the account, compares bcrypt, with a dummy hash if the email is unknown so timing does not leak. Then it creates a session in Redis, a hash with the user id, agent, IP and the hash of the refresh token, with a seven day TTL. It signs a fifteen minute access JWT and a seven day refresh JWT, both carrying the user id and session id.`,
          keyPoints: [
            'Login: limiter, bcrypt with dummy-hash timing equalisation, Redis session, two JWTs, cookie plus body',
            'Expiry: 401, single-flight interceptor, refresh route, Lua compare-and-swap, retry',
            'Reuse detection kills the session',
            'Name real routes: POST /auth/login, POST /auth/refresh',
          ],
          extra: "If pushed: The refresh token is set as an httpOnly cookie; the access token comes back in the body and the app keeps it in memory. Fifteen minutes later a request returns 401. The axios interceptor queues everything behind a single refresh call to the refresh route. The server verifies the refresh JWT, loads the session, and runs a Lua script in Redis that compares the stored hash to the presented token's hash and swaps in the new one atomically. Then it returns a new access token, the interceptor retries the queued requests, and the user notices nothing. If the hash does not match, that token was already used, so the session is deleted and the user must log in again. Real routes under /api/auth: register, login, refresh, google, google/callback, forgot-password, reset-password, verify-email, resend-verification, change-password, logout, logout-all, sessions, sessions/:id. Real files: backend/src/services/auth.service.ts, backend/src/services/redis/session.service.ts, client/src/lib/axios-client.ts.",
          pushbacks: [
            { challenge: "You said the user notices nothing. What if two tabs refresh at the same time?", answer: "Then they notice. Both send the same cookie, one rotates, and the other looks like a replay, so my reuse detection destroys the session and logs them out. There is no grace window. Inside one tab I avoid it with the single-flight queue, across tabs I do not, and I would add a short overlap window or a browser lock." },
          ],
          code: { lang: 'text', caption: 'Login and refresh as a numbered flow (real names from auth.service.ts, session.service.ts, axios-client.ts)', source: `LOGIN  POST /api/auth/login
 1 authLimiter (counts failures only)
 2 verifyUserService: findAccount, bcrypt compare (DUMMY hash if no account)
 3 createSessionService: Redis HSET session:<id> (7d TTL), SADD user:<uid>:sessions
 4 sign access JWT (15m) + refresh JWT (7d), payload {userId, sessionId}
 5 Set-Cookie refresh (httpOnly, Lax); body { access_token }

EXPIRED  any route -> 401
 6 interceptor: isRefreshing? queue : POST /api/auth/refresh (cookie)
 7 refreshAccessTokenService: verify JWT, getSession, isValid
 8 Lua COMPARE_AND_ROTATE: invalid | reused | rotated
 9 rotated: new access token; reused: delete session, 401
10 interceptor replays queued requests with the new token` },
        },
        {
          id: 'iax-explain-project-3',
          kind: 'open',
          bridge: 'Pushing on that: Now the data view. What is stored where, and what survives a crash?',
          interviewer: 'Walk me through what state exists, where it lives, and what happens on a crash or a retry.',
          modelAnswer: `Four places. Postgres holds everything durable: seven tables, users, accounts, workspaces, roles, workspace members, projects and tasks, with foreign keys and cascades. It survives anything.\n\nRedis holds expiring and shared state: session hashes and a per-user set of session ids, one-time reset and verification tokens stored as hashes, and rate-limit counters. All of it has a TTL, so a Redis loss means everyone logs in again, not data loss.\n\nThe browser holds the access token in memory only, so a reload means a silent refresh through the cookie.`,
          keyPoints: [
            'Postgres: seven tables, durable; Redis: sessions, one-time tokens, limiter counters, all with TTLs',
            'Browser: access token in memory only',
            'The API is stateless in process memory, so tasks are replaceable',
            'Cross-store crash window: password change then session revoke',
          ],
          extra: "If pushed: On a crash: a task dying just means ECS starts another, because the API keeps no state in process memory. A request in flight is lost and the client retries. The weak spots are where two stores must agree: password reset updates Postgres then revokes sessions in Redis, and a crash between them leaves the old sessions alive. Redis keys: session:<id> (hash), user:<userId>:sessions (set), pwreset:<hash> and emailverify:<hash> with their user-keyed counterparts, and the rate-limit-redis counters with per-limiter prefixes. Postgres pool is 15 max per task. A Redis outage takes the API down because sessions and the limiter both depend on it.",
          pushbacks: [
            { challenge: "If Redis loses data, everyone is logged out. Is that acceptable for a product?", answer: "For a young product it is a tolerable failure, the data is rebuildable and nothing durable is lost, but it is a bad experience and it would be an incident. With real users I would run a replicated managed Redis and accept that an asynchronous failover can still lose the most recent writes, including a just-rotated token." },
          ],
        },
        {
          id: 'iax-explain-project-4',
          kind: 'mcq',
          bridge: 'Say more: A check on the order of the middleware and who owns what.',
          interviewer: 'For a protected route like creating a task, which order of responsibilities is correct?',
          options: [
            { text: 'Controller validates, then roleGuard, then authenticate, then the service queries.', why: 'Authentication must come first; nothing else is meaningful without a verified user.' },
            { text: 'The service checks the role, then the controller queries Postgres directly.', why: 'Services own the queries and controllers stay thin; the permission check is not inside the service.' },
            { text: 'authenticate (JWT, user, Redis session) then the controller parses with Zod, resolves the caller role in the workspace, calls roleGuard, then the service runs workspace-scoped SQL.', why: 'Correct. authenticate is Express middleware; role lookup and roleGuard are called inside the controller; the service owns the queries.' },
            { text: 'The load balancer checks the permission before forwarding.', why: 'The ALB only does TLS termination, health checks and routing.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'iax-explain-project-5',
          kind: 'open',
          bridge: 'Draw the architecture for me and tell me the weakest part.',
          interviewer: 'Now draw it, and tell me the weakest part, how it scales, and what you would change.',
          modelAnswer: `The shape is a layered monolith: routes, controllers, services, one Postgres, one Redis, behind an ALB, with a static SPA on CloudFront. I chose a monolith because registration writes five rows in one transaction and I wanted that to stay a transaction.\n\nThe weakest part is the cookie topology. The app and API are on different registrable domains but the refresh cookie is SameSite Lax, so I expect silent refresh to fail in the deployed environment. I have reasoned it, not yet watched it in a browser. Second, Redis is on every request path. Third, there is one environment.`,
          keyPoints: [
            'Layered monolith by choice: transaction across five rows',
            'Weakest first: cross-site Lax cookie, expected not observed',
            'Then Redis on every request, one environment',
            'Scale: stateless tasks; limits are fan-out and connection ceiling; no capacity number',
            'Change: shared domain and cert, route-level permissions, second environment',
          ],
          extra: "If pushed: Scaling: the API is stateless so I can add tasks; the first limits would be per-request fan-out of four or five queries and the database connection ceiling, fifteen per task. I have no load numbers to quote. What I would change: one parent domain with a real certificate, route-level permission middleware, and a second environment. Ranked weak spots live in PLAN.md and the guide: cross-site cookie, Redis hard dependency, rollback workflow that probably does not switch images, single environment with mutable ECR tags, self-signed ALB certificate. The k6 README says single-machine results were noise, so never quote a throughput figure for AstriX.",
          pushbacks: [
            { challenge: "You list serious weaknesses and still call it production-shaped. Which is it: robust or broken?", answer: "Neither word fits well. It is a working system with fail-safe behaviour in some places, such as boot guards, redacted logs and gated deploys, and known open gaps in others. I name the gaps because they are bounded and written down, and I would not call it production-proven." },
            { challenge: "Why not microservices if you care about scale?", answer: "Because the scale concern is hypothetical and the cost is real: I would give up a single transaction for registration and add network failure modes. If a part had a different scaling profile, like email sending, I would split that off first as a queue-backed worker." },
          ],
          code: { lang: 'text', caption: 'Architecture sketch to reproduce on a whiteboard', source: `[Browser] --> [CloudFront + S3 (SPA)]
    |
    +--HTTPS--> [ALB] --> [Fargate x2, Express]
                              |       |
                          [Postgres] [Redis]
Weakest: cookie topology (different sites), Redis on every request, one env` },
        },
      ],
      takeaway: 'Purpose, four components, one traced request, where state lives, then the honest weakest part. Everything else in this file is a deeper follow-up on one of those beats.',
    },
    {
      id: 'iax-pitch',
      title: 'Tell me about AstriX: the opener and the honesty questions behind it',
      level: 'warmup',
      setup: 'A hiring manager picks AstriX from your resume as the project to discuss. The opener is easy; the follow-ups test whether anything you said is inflated. Every answer below is something you can defend from the repo.',
      steps: [
        {
          id: 'iax-pitch-1',
          kind: 'open',
          interviewer: 'I see AstriX on your resume. Tell me about it in about thirty seconds.',
          modelAnswer: `AstriX is a Jira-style workspace, project and task manager that I built full stack. A React single-page app talks to an Express and TypeScript API, with Postgres through Drizzle for the data and Redis for sessions, one-time tokens and rate limiting.\n\nThe part I would point at is authentication: a short-lived JWT plus a rotating refresh token in an httpOnly cookie, backed by a server-side session so logout really revokes. It is deployed on AWS with Terraform: S3 and CloudFront for the app, an ALB and ECS Fargate for the API, and GitHub Actions for CI/CD.`,
          keyPoints: [
            'Say what it is, the stack, the interesting part (auth), and the proof it is real (AWS, Terraform, a real migration), then stop',
            'Say Postgres and Redis, not MongoDB: the current code has no MongoDB (see the next chain)',
            'Do not add users, traffic or scale: none is in the evidence',
            '[confirm: the role and circumstances: solo project, course project or self-directed; say whichever is true]',
          ],
          extra: "If pushed: It started on MongoDB and I migrated the data layer to Postgres and Redis part-way through, which is where I learned the most. Stop at about thirty seconds; the two-minute and five-minute versions in the AstriX guide are supersets. Say Postgres and Redis. The repository history was reset on 2026-09-16 and replayed as dated commits, so the January 2026 commit dates are replayed chronology; if someone reads the log, say the history was rewritten rather than defending the dates.",
        },
        {
          id: 'iax-pitch-2',
          kind: 'open',
          bridge: 'Different angle: You said deployed on AWS. Is it in production? Who uses it?',
          interviewer: 'Is this in production, and who uses it?',
          modelAnswer: `It is deployed to AWS in one environment that happens to be named dev, and because it is the only one it is de facto production. But I would not claim real users or traffic, because I have none to point at.\n\nI do have a k6 load suite, but its own README says the p95 flipped between seconds and tens of milliseconds with no code change, so a single-machine run is noise. I treat it as a tool and a method, not a capacity number.\n\nWhat I would want before real users is a real domain with a proper certificate, because the load balancer certificate is self-signed today, and a second environment.`,
          keyPoints: [
            'One environment, named dev, which is de facto production',
            'No claim of users, uptime or scale',
            'Load-test numbers are not a capacity claim',
            'Names what is missing: real domain and cert, second environment',
          ],
          extra: "The k6 README in backend/loadtest records p95 flipping between roughly 2.1-2.7 s and 55-101 ms with no code change, which is why no throughput or latency number from AstriX should be quoted. Environment name, region and prefix: dev, us-east-1, astrix-dev-*.",
          pushbacks: [
            { challenge: "Calling a single environment named dev 'de facto production' sounds like spin. Either it is production or it is a dev box.", answer: "It is the only deployed environment, so there is nowhere else for traffic to go, but it has never had real users. I would call it a single deployed environment that is production-shaped, and I would not use the word production in a claim about users or reliability." },
          ],
        },
        {
          id: 'iax-pitch-3',
          kind: 'open',
          bridge: 'Now be specific: If it is not in front of users, what makes you call it deployed rather than a demo?',
          interviewer: 'So what separates this from a demo on a laptop?',
          modelAnswer: `Mostly the delivery path and the failure posture, not the traffic. Infrastructure is code: nine Terraform modules for the network, security groups, load balancer, ECS, ECR, CloudFront and S3, parameter store, IAM and a certificate. Deploys run from GitHub Actions using OIDC, so there are no stored AWS keys, and a deploy is gated on tests, an image scan and a migration step.\n\nThe app refuses to boot in production with missing or localhost config, the health endpoint really checks Postgres and Redis, and logs redact credentials.\n\nBut I would call it production-shaped, not production-proven. The difference is operating it under real load, and I have not.`,
          keyPoints: [
            'Evidence: nine Terraform modules, OIDC deploys, test and scan gates, boot guard, redacted logs',
            'Language to use: production-shaped, not production-proven',
            'Never upgrade to production-proven',
          ],
          extra: "The nine modules are cloudfront_s3, security, networking, alb, ecr, ecs, parameter-store, iam and acm under infra/modules, composed from infra/environments/dev/main.tf. Postgres and Redis are not among them: their URLs are SSM parameters set out of band.",
        },
        {
          id: 'iax-pitch-4',
          kind: 'open',
          bridge: 'Follow-up on that, and a little blunter: how do I know this is not AI-generated boilerplate?',
          interviewer: 'Plenty of candidates generate a project like this. Why should I believe you understand it?',
          modelAnswer: `Some commits are co-authored with an AI assistant, and the trailers say so. I decided the design: Postgres plus Redis, the access and refresh token scheme, revocable sessions in Redis, and the phased migration. The assistant drafted parts of the port and the hardening, and I checked them with integration tests on real Postgres and Redis.\n\nWhat shows I understand it is the failures: the port missed three unique constraints and I missed them in review, the logs carried Authorization headers until I fixed it, and I can tell you what is still wrong, like the cookie topology and the unrehearsed rollback workflow. Pick any file and I will walk through it.`,
          keyPoints: [
            'Admit AI assistance plainly; the commit trailers are public so denial would be caught',
            'Evidence of understanding: specific failures, specific fixes, specific open weaknesses',
            '[confirm: exactly which parts you wrote versus reviewed; say your true split and be ready to defend any file you name]',
            'If pushed, offer to pick a line: the Lua rotation script in session.service.ts is a good one',
          ],
          extra: "The migration commit 3e75712 carries a Co-Authored-By trailer for an AI assistant, so the claim is checkable and denial would backfire. Prepare three files you can walk line by line, for example backend/src/services/redis/session.service.ts, backend/src/config/production-config.ts and backend/src/utils/logger.ts. [confirm: which files you wrote by hand versus reviewed and edited]",
          pushbacks: [
            { challenge: "Reviewing generated code is not the same as being able to write it. Could you rebuild the refresh rotation from a blank file?", answer: "I could rebuild the design on a whiteboard right now: store a hash of the current refresh token on the session, compare and swap it atomically, and treat a mismatch as reuse. I might need the documentation for the Lua syntax and the ioredis eval call. What I am sure of is why each piece exists, and I would rather show you that than claim I typed every character." },
          ],
        },
        {
          id: 'iax-pitch-5',
          kind: 'mcq',
          bridge: 'Last one on the pitch. Which sentence would you be unable to defend if you added it?',
          interviewer: 'Which of these sentences could you not defend if you added it to that pitch?',
          options: [
            { text: 'It serves real customers at scale.', why: 'Correct choice. Nothing in the repo shows users, traffic, uptime or scale, and the load-test README tells you not to quote its numbers as capacity.' },
            { text: 'It is deployed to AWS and described entirely in Terraform.', why: 'Defensible: the infra directory has modules for the VPC, ALB, ECS, ECR, CloudFront and S3, SSM, IAM and ACM. Postgres and Redis are the exception: they are external managed services, not Terraform-created.' },
            { text: 'Refresh tokens are single use and rotate with an atomic compare-and-swap in Redis.', why: 'Defensible: a Lua script compares the stored hash and swaps it in one step; a mismatch kills the session.' },
            { text: 'I migrated the data layer from MongoDB to Postgres and Redis.', why: 'Defensible: commit 3e75712 does exactly that, following a phased migration plan.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'What it is, the stack, the auth design, proof it is real, then the honest limits. Production-shaped is defensible; production-proven is not.',
    },
    {
      id: 'iax-mongo',
      title: 'The resume says MongoDB; the repo says Postgres',
      level: 'core',
      setup: 'Your AstriX line on the resume lists MongoDB. The current repository, which an interviewer may open on GitHub, uses PostgreSQL through Drizzle and Redis, with no MongoDB. This is the single most likely discrepancy to be found, so rehearse exactly what to say.',
      steps: [
        {
          id: 'iax-mongo-1',
          kind: 'open',
          interviewer: 'Your resume lists MongoDB for AstriX, but I just opened the repo and I see Postgres and Drizzle. Which is it?',
          modelAnswer: `Both, at different points in the project's life, and the resume line is out of date, which is my mistake. AstriX started on MongoDB with Mongoose. In September I migrated the whole data layer to Postgres through Drizzle, with Redis for sessions, tokens and rate limiting. What is in the repo and deployed today is Postgres and Redis, and there is no MongoDB left in the code.\n\nThe resume stack line should read Postgres and Redis.`,
          keyPoints: [
            'Evidence: the project began on Mongoose; commit 3e75712 (2026-09-18) migrated to Drizzle and Postgres; no MongoDB remains in the current code',
            'Own it in the first sentence: the resume stack line is stale',
            'Do not defend MongoDB as current: the repo contradicts you in seconds',
            'Action for you: change the resume line to PostgreSQL, Drizzle, Redis (and optionally mention the migration from MongoDB)',
            '[confirm: whether you also used MongoDB in another project; if so, say that project, not AstriX]',
          ],
          extra: "Evidence you can cite: commit 3e75712 (2026-09-18) 'migrate from Mongoose/MongoDB to Drizzle ORM/Postgres'; commit 395290c replaced MONGO_URI with Postgres and Redis secrets in infra. Some leftovers still say Mongo (README, Architecture.md, infra README, security-group comments), which is why an interviewer skimming docs may see it. Suggested resume line: Node.js, Express, TypeScript, PostgreSQL (Drizzle), Redis, React, Docker, Terraform, AWS.",
          pushbacks: [
            { challenge: "So your resume was wrong. What else on it is out of date, and why should I trust the rest?", answer: "That is the right question. This line described the first version and I did not update it after the migration, which is my mistake and I have corrected it. The rest I have checked against the repositories for this conversation, and where a number or a tool is not backed by code I will say so as I go." },
          ],
        },
        {
          id: 'iax-mongo-2',
          kind: 'open',
          bridge: 'Let me test that: So can you say you have MongoDB experience from this project?',
          interviewer: 'Then what MongoDB experience can you actually claim from AstriX?',
          modelAnswer: `The first version used it, so I have hands-on experience with Mongoose models, populate chains, aggregation with facet for the dashboard analytics, and a Mongo-backed rate limiter. And I have the more useful experience of porting off it: what the document model made easy, and what I had to rebuild when I moved.\n\nWhat I would not claim is running MongoDB in production, because the deployed version never used it. So I'd describe my MongoDB experience as development-level, from the first version of this project.`,
          keyPoints: [
            'Real evidence: the pre-migration code used Mongoose models, populate, a facet aggregation and rate-limit-mongo',
            'Claim development-level experience only',
            'Never claim production MongoDB operation',
            '[confirm: any MongoDB use outside AstriX, e.g. in coursework]',
          ],
          extra: "Mongo-specific things that really existed before the port: Mongoose models under backend/src/models, populate chains, a facet aggregation for the dashboard, and the rate-limit-mongo store with its ambient type declaration. They were removed in the port, so your Mongo experience is development-level and about one version of one project.",
          pushbacks: [
            { challenge: "Development-level on one project is not much. Would you be comfortable owning a MongoDB deployment?", answer: "Not on that evidence alone, no. I would be comfortable building against it and I understand the document model trade-offs, but replication, sharding and index tuning in production are things I would have to learn, and I would say that at the start of the job." },
          ],
        },
        {
          id: 'iax-mongo-3',
          kind: 'open',
          bridge: 'Next: Why did you migrate? Was Mongo wrong?',
          interviewer: 'Why did you migrate off MongoDB, and was it the wrong choice?',
          modelAnswer: `It was not wrong in general; it was mismatched to this domain. The data is relational. A task references a project, a workspace and an assignee, and a membership joins users to workspaces with a role. In Mongo I stitched that with populate chains in application memory and did manual cascade deletes. In Postgres it is a join and ON DELETE CASCADE.\n\nI also wanted the database to enforce things: a unique user and workspace pair, enums, composite indexes shaped to the list query. And the dashboard aggregation became one count with FILTER query.\n\nHonestly, I could not have said that clearly without building it on Mongo first.`,
          keyPoints: [
            'Reason: relational domain, populate chains and manual cascades versus joins and ON DELETE CASCADE',
            'Database-enforced invariants: unique membership, enums, composite indexes',
            'Analytics: a facet aggregation became count(*) FILTER (WHERE ...)',
            'Phased plan in backend/migrations; the Mongo app kept working until cutover',
          ],
          extra: "The stated goal in backend/migrations/PLAN.md was a scalable, properly indexed data layer, not a framework or architecture change; routes, controllers and services kept their shape. Mongo can model this domain, so the honest claim is mismatch of access pattern, not that Mongo is bad.",
          pushbacks: [
            { challenge: "Every Mongo-to-SQL story says the domain is relational. Did you actually measure anything, or was this taste?", answer: "Mostly reasoning about code, not measurement. I counted populate chains and manual cascade deletes I was maintaining, and I knew I wanted database-enforced uniqueness and joins. I did not benchmark the two stores, so I would not claim a performance win; the win I can show is fewer round trips in code and constraints enforced by the database." },
          ],
        },
        {
          id: 'iax-mongo-4',
          kind: 'mcq',
          bridge: 'Fine. Now something about what the migration cost you.',
          interviewer: 'Which of these did the migration actually cost you?',
          options: [
            { text: 'Nothing; Drizzle ported every constraint automatically.', why: 'Wrong: the port was AI-assisted and reviewed by me, and nothing in it carried constraints over automatically.' },
            { text: 'The API routes had to be renamed.', why: 'Wrong: the stated goal was a data-layer change, not an API or architecture change; routes stayed the same.' },
            { text: 'Redis lost all sessions at cutover.', why: 'Not in the evidence; sessions were newly introduced to Redis in the port.' },
            { text: 'Three unique constraints were silently lost in the first Drizzle schema: invite code, task code and the provider identity pair.', why: 'Correct. Commit 57d744a and migration 0003 repair it; duplicates could be stored and Google logins could double-link.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'iax-mongo-5',
          kind: 'open',
          bridge: 'Okay. This suggests the migration was sloppy. Convince me otherwise.',
          interviewer: 'Losing three unique constraints sounds sloppy. What did you do about it, and what is different now?',
          modelAnswer: `It was a real miss and it was mine. The port was AI-assisted, and the commit carries the assistant's co-author trailer. I reviewed the generated schema column by column and did not diff constraints against the old model. Task codes were only three hex characters at the time, so duplicates were certain.\n\nThe repair went in the right order: a prelude in migration 0003 rewrote only duplicated rows, then created the unique indexes, so the index creation could not fail mid-deploy. I also widened the codes to 128 bits for invites and 48 bits for task codes.`,
          keyPoints: [
            'Admit the root cause: columns copied, constraints not diffed',
            'Repair order: fix duplicate data first, then create the unique index',
            'Process fix: CI drift check plus constraint-level review',
            'This is the same story as the Debug chain on lost unique constraints; keep the details identical',
          ],
          extra: "If pushed: What changed is the process: a pull request check now runs drizzle-kit check, then generates a migration and fails if that changes the migrations folder, so schema and migrations cannot drift. And I review constraint diffs, not just columns. Drizzle migrations are SQL files you can hand-edit, which is why a prelude before CREATE UNIQUE INDEX was possible. The drift check in pr-check.yml runs drizzle-kit check and then a generate named drift-check and fails if the migrations folder changes.",
          pushbacks: [
            { challenge: "Sloppy is sloppy. Why should I believe the second pass is any more careful?", answer: "Because the second pass is mechanical, not a promise: CI now fails if the schema and migrations disagree, and the integration tests run against a real Postgres. I am not claiming I will never miss anything, I am claiming this class of miss now fails the build." },
          ],
          code: { lang: "sql", caption: "backend/src/db/migrations/0003_restore_unique_constraints.sql:1-11 (trimmed)", source: "-- Hand-written prelude: rows written while these constraints were missing may\n-- violate them, which would make CREATE UNIQUE INDEX fail mid-deploy.\nUPDATE \"tasks\" SET \"task_code\" = 'task-' || substr(md5(\"id\"::text), 1, 12)\nWHERE \"task_code\" IN (SELECT \"task_code\" FROM \"tasks\" GROUP BY \"task_code\" HAVING count(*) > 1);\n-- A duplicated OAuth identity is a double-linked login; keep the oldest link.\nDELETE FROM \"accounts\" a USING \"accounts\" b\nWHERE a.\"provider\" = b.\"provider\" AND a.\"provider_id\" = b.\"provider_id\"\n  AND (a.\"created_at\", a.\"id\") > (b.\"created_at\", b.\"id\");" },
        },
      ],
      takeaway: 'Own the stale resume line in your first sentence, claim only development-level MongoDB experience, and turn the migration into the strong story it is. Then fix the resume.',
    },
    {
      id: 'iax-numbers',
      title: '40 endpoints and 3 roles: how the numbers are counted',
      level: 'warmup',
      setup: 'The resume says 40 REST endpoints and 3 roles. An interviewer will ask what they are, how you counted, and whether REST is the right word. Both numbers were verified against the repository.',
      steps: [
        {
          id: 'iax-numbers-1',
          kind: 'open',
          interviewer: 'You say forty REST endpoints. What are they, roughly?',
          modelAnswer: `They are the route registrations under the /api base path, across six routers. Auth has fourteen: register, login, refresh, Google start and callback, forgot and reset password, email verification and resend, change password, logout, log out everywhere, list sessions and revoke one. Workspaces have eleven, projects six, tasks five, the current-user routes three, and the member join route one.\n\nThat is forty. On top of that there are health and metrics routes outside /api, and a Swagger page in non-production, which I do not count.`,
          keyPoints: [
            'Auth 14 + workspace 11 + project 6 + task 5 + user 3 + member 1 = 40, counted from the route files',
            'Health, metrics and Swagger are outside the count',
            'You counted these yourself; if the code has changed since, recount before the interview',
          ],
          extra: "Route files: auth.route.ts 14, workspace.routes.ts 11, project.route.ts 6, task.route.ts 5, user.route.ts 3, member.route.ts 1. Outside the count: /health, /metrics (mounted in app.ts, not under /api) and /api/docs in non-production. Recount before the interview if the repo has changed.",
          code: { lang: "typescript", caption: "backend/src/routes/auth.route.ts:62-114 (trimmed)", source: "authRoutes.post(\"/register\", authLimiter, registerUserController);\nauthRoutes.post(\"/login\", authLimiter, loginController);\nauthRoutes.post(\"/refresh\", refreshLimiter, refreshTokenController);\nauthRoutes.get(\"/google\", oauthLimiter, (req, res) => { /* state cookie, redirect */ });\nauthRoutes.get(\"/google/callback\", oauthLimiter, googleCallbackController);\nauthRoutes.post(\"/logout\", logOutController);\nauthRoutes.post(\"/logout-all\", authenticate, logOutAllController);\nauthRoutes.get(\"/sessions\", authenticate, getSessionsController);\nauthRoutes.delete(\"/sessions/:id\", authenticate, revokeSessionController);" },
        },
        {
          id: 'iax-numbers-2',
          kind: 'open',
          bridge: 'Pushing on that: Is it fair to call forty routes a big API? How would you describe the surface honestly?',
          interviewer: 'Forty endpoints sounds like a lot for a task tracker. Is that padding?',
          modelAnswer: `It is not padding, but it is not a measure of difficulty either, so I would not lead with it. Fourteen of them are authentication and session management, which is where the interesting engineering is. The rest are fairly standard create, read, update and delete over workspaces, projects and tasks.\n\nI quote the number so you can see the surface is real, not to impress. What I would rather discuss is the depth behind a few of them, like refresh with reuse detection, or join by invite code, which is race-safe through a unique index.`,
          keyPoints: [
            'Do not oversell a count; redirect to depth',
            'Most routes are CRUD; the auth and session routes are the substantive ones',
            'Offer two concrete deep-dive routes',
          ],
          extra: "The resume number is a count of route registrations. It says nothing about depth; the interesting surface is refresh rotation, join-by-invite and the tenant-scoped task queries.",
          pushbacks: [
            { challenge: "I count what you do with routes as CRUD plus login. Forty is inflated.", answer: "I agree CRUD is most of the count, and I said so. The number is accurate as a route count, but it is not the reason I would call the project substantial. The depth is in about five of them, and I am happy to go through any of those instead." },
          ],
        },
        {
          id: 'iax-numbers-4',
          kind: 'open',
          bridge: 'Say more: You called them REST endpoints. Look at the URLs: are they REST?',
          interviewer: 'I see URLs like /workspace/create/new and /workspace/update/:id. That is not really REST, is it?',
          modelAnswer: `You are right. Those are RPC-style URLs, with the verb in the path. A strict REST design would use POST /workspaces and PUT or PATCH /workspaces/:id, and let the HTTP method carry the verb.\n\nIt is JSON over HTTP with resource-ish grouping, resource ids in the path, and HTTP status codes used meaningfully, but I would call it a REST-style API rather than REST. If I were redoing it I would clean up the URLs and add a versioned prefix. It does not change how the system works, but it is the kind of thing a reviewer should catch.`,
          keyPoints: [
            'Concede immediately; do not defend the URL shapes',
            'Strict REST: nouns in paths, HTTP methods as verbs',
            'Honest label: REST-style or JSON over HTTP',
            'Cleanup would add versioning and consistent resource paths',
          ],
          extra: "Examples from the workspace router: POST /workspace/create/new, PUT /workspace/update/:id, DELETE /workspace/delete/:id, POST /workspace/:id/leave. A resource-oriented version would be POST /workspaces, PATCH /workspaces/:id, DELETE /workspaces/:id. Richardson maturity level 2 is a fair description at best.",
          pushbacks: [
            { challenge: "If the URLs are RPC-style, why does the resume say REST?", answer: "Because I used the word loosely, the way many people do for JSON over HTTP. If I rewrote the resume I would say REST-style API. I would rather concede the label than argue about the URL design, which is the part that is actually worth fixing." },
          ],
        },
        {
          id: 'iax-numbers-5',
          kind: 'open',
          bridge: 'You said role-based access control with granular permissions. Three roles is not very granular.',
          interviewer: 'Three roles and fourteen permissions. Is that really granular RBAC?',
          modelAnswer: `It is permission-based rather than purely role-based, which is a bit more flexible than checking role names, but I would not call it very granular. Three fixed roles map to static permission lists in code, and the checks are per action: create task, edit project, remove member and so on.\n\nWhat I'd say is that it enforces workspace-level permissions correctly: the role is resolved per workspace, because a user can be an owner in one workspace and a member in another. Where I would not oversell it: roles are not user-definable, there is no per-resource permission, and one permission, ADD_MEMBER, is defined but not enforced anywhere because joining is by invite link.`,
          keyPoints: [
            'Accurate framing: static role-to-permission map, enforced per workspace',
            'Name the limits: fixed roles, no per-resource permissions, ADD_MEMBER unenforced',
            'Suggested resume wording: role-based access control with workspace-scoped permissions',
            'The resume says RBAC middleware; the real mechanism is a guard function called inside controllers (next chains)',
          ],
          extra: "Counts: owner 14 permissions, admin 9, member 3, from backend/src/utils/role-permission.ts. ADD_MEMBER exists in the enum and the admin and owner lists but no controller calls roleGuard with it; joining is invite-code self-service.",
          pushbacks: [
            { challenge: "So the permission model has a dead permission and a decorative database column. Is any of the RBAC reliable?", answer: "The parts that guard actions are reliable and tested: create, edit and delete for projects and tasks, role changes, member removal and workspace settings all go through the guard. The dead permission and the unused column are cleanup items I have written down, and I would not present them as working features." },
          ],
        },
      ],
      takeaway: 'Forty is real (14+11+6+5+3+1), three roles is real, but REST and granular are claims you should soften to REST-style and workspace-scoped.',
    },
    {
      id: 'iax-stack',
      title: 'Why this stack: Express, Postgres, Redis, Drizzle, React',
      level: 'warmup',
      setup: 'A friendly engineer asks why you picked each technology. These are trivial on purpose: they test whether you chose or just copied.',
      steps: [
        {
          id: 'iax-stack-1',
          kind: 'open',
          interviewer: 'Why did you pick this stack, and what would you pick differently?',
          modelAnswer: `Express and TypeScript because I know them well and the API is small enough that a heavier framework buys nothing. Postgres because the data is relational and I wanted foreign keys, transactions and enforced uniqueness. Redis for the things that expire or need atomic steps: sessions, one-time tokens, and rate-limit counters that must be shared across containers. Drizzle because I wanted SQL to stay visible. React with TanStack Query for server state.\n\nWhat I would change: I would start on Postgres from day one instead of migrating, and I would put permission checks in route-level middleware rather than in each controller.`,
          keyPoints: [
            'Each choice paired with a reason, not a brand',
            'Express: small API, known tool; Postgres: relational; Redis: expiry and atomics',
            'Drizzle: SQL stays visible; hand-editable SQL migrations',
            'Two things you would change: start on Postgres; central permission middleware',
          ],
          extra: "Pool settings: PG_MAX_POOL_SIZE 15 and PG_MIN_POOL_SIZE 2 per task. Redis carries session hashes (7 day TTL), one-time tokens (GETDEL) and shared rate-limit counters so limits apply across all ECS tasks.",
        },
        {
          id: 'iax-stack-2',
          kind: 'oneword',
          bridge: 'Different angle: Redis is doing three jobs for you. Single-use tokens are consumed atomically with one Redis command. Which?',
          interviewer: 'Which Redis command fetches and deletes a key in one atomic step, which you use to make reset tokens single-use?',
          accepted: ['getdel', 'GETDEL'],
          explanation: 'GETDEL returns the value and removes the key in one step, so two concurrent attempts to use the same reset token cannot both succeed. A separate GET then DEL would leave a race window between the two calls.',
        },
        {
          id: 'iax-stack-3',
          kind: 'open',
          bridge: 'Now be specific: You said Drizzle keeps SQL visible. Why not Prisma?',
          interviewer: 'Why Drizzle instead of Prisma or a plain query builder?',
          modelAnswer: `Mainly visibility and control. Drizzle reads like SQL, so a reviewer can see the join, the where clause and the returning clause. Its migrations are plain SQL files I can hand-edit, which I needed for migration 0003, where I had to de-duplicate rows before creating unique indexes. There is no separate query-engine binary in the image either.\n\nThe cost is less hand-holding: relations and nullable joins are on me, for example choosing a left join so unassigned tasks are not dropped, and the circular users and workspaces foreign key needed a type-annotation workaround. For a bigger team I would weigh Prisma's ergonomics against that.`,
          keyPoints: [
            'Reasons: SQL visibility, hand-editable SQL migrations, no engine binary',
            'Real example: the data-repair prelude in migration 0003',
            'Trade-off: less hand-holding; left join choices and a circular-reference workaround',
          ],
          extra: "Drizzle needs an AnyPgColumn type annotation for the circular reference between users.current_workspace_id and workspaces.owner_id. Prisma bundles a query engine and a more opinionated migration workflow; Drizzle migrations are plain SQL you can edit.",
          pushbacks: [
            { challenge: "Prisma gives you more safety and a better developer experience. You picked the harder tool.", answer: "It is a trade-off, and for a larger team I would weigh Prisma seriously. Here I wanted the SQL visible and the migrations editable, and migration 0003 is the proof I needed that: a prelude of UPDATE and DELETE statements before the unique indexes. I accept less hand-holding in return." },
          ],
        },
        {
          id: 'iax-stack-5',
          kind: 'open',
          bridge: 'Let me test that: So why did you not just use a managed auth provider like Cognito or Auth0?',
          interviewer: 'You built authentication yourself. Why not use an off-the-shelf provider?',
          modelAnswer: `For a product with real users I would seriously consider one, because rolling your own auth is a liability. I built it here because understanding the mechanics was a goal: rotation with reuse detection, revocable sessions, hashed single-use tokens.\n\nThe cost is that I own every bug, and I have not had an external security review. The cookie topology issue shows I can still get the integration wrong.\n\nIf this went to customers I would put an identity provider in front and keep the workspace RBAC and tenancy scoping as the application layer, because no provider gives you those. Mapping a provider subject into my accounts table would be a small change.`,
          keyPoints: [
            'Concede that a provider is right for real users; building it was for learning',
            'Own the cost: you own every auth bug and have had no external review',
            'Keep: workspace RBAC and tenancy scoping; replace: sessions and token issuing',
            'accounts table already models provider identities',
          ],
          extra: "accounts already stores (provider, provider_id), so an identity provider subject maps to a row. What an IdP does not give you is workspace RBAC and tenant scoping; those stay in the application.",
          pushbacks: [
            { challenge: "You said rolling your own auth is a liability, and you did it anyway. That sounds like resume padding.", answer: "I did it to learn the mechanics, and I said that up front. I would not recommend it for a customer-facing product without an external review. What I can show is that I know where the sharp edges are: rotation races, enumeration, account pre-hijacking, token storage." },
          ],
        },
      ],
      takeaway: 'Every choice should have a reason that is not a brand name, and one honest thing you would change.',
    },
    {
      id: 'iax-fundamentals',
      title: 'Fundamentals an interviewer uses to test whether you are bluffing',
      level: 'warmup',
      setup: 'A senior engineer is not interested in your pitch. They ask definitional questions about the words you used on the resume: JWT, httpOnly, CORS, CSRF, hashing. Short, exact answers win here.',
      steps: [
        {
          id: 'iax-fundamentals-1',
          kind: 'open',
          interviewer: 'You say dual-token JWT. What is a JWT, exactly, and what does dual-token mean?',
          modelAnswer: `A JWT is three base64url parts separated by dots: a header, a payload of claims, and a signature. The server signs header and payload with a secret, so it can later tell whether the token was altered. It is signed, not encrypted: anyone holding it can read the payload, so you never put secrets in it.\n\nDual-token means two of them with different jobs. A short-lived access token, fifteen minutes, goes in the Authorization header on every request. A longer-lived refresh token, seven days, lives in an httpOnly cookie and is used only to get a new access token. Mine are HS256 signed, with two different secrets.`,
          keyPoints: [
            'Header.payload.signature, base64url; signed not encrypted',
            'Access 15 minutes (header); refresh 7 days (httpOnly cookie)',
            'HS256 with two separate secrets, audience pinned to user',
            'Payload carries userId and sessionId',
          ],
          extra: "HS256 is HMAC-SHA256 with a shared secret. jsonwebtoken options audience and algorithm are pinned on both sign and verify so a token cannot be accepted under a different algorithm. The payload fields here are userId and sessionId plus the standard iat, exp, aud.",
          code: { lang: "typescript", caption: "backend/src/utils/jwt.ts:8-21 (trimmed)", source: "const defaults: SignOptions = {\n  audience: [\"user\"],\n  algorithm: \"HS256\",\n};\n\nexport const accessTokenSignOptions = {\n  expiresIn: config.JWT.ACCESS_TOKEN_EXPIRES_IN || \"15m\",\n  secret: config.JWT.ACCESS_TOKEN_SECRET,\n};\nexport const refreshTokenSignOptions = {\n  expiresIn: config.JWT.REFRESH_TOKEN_EXPIRES_IN || \"7d\",\n  secret: config.JWT.REFRESH_TOKEN_SECRET,\n};" },
        },
        {
          id: 'iax-fundamentals-2',
          kind: 'mcq',
          bridge: 'Next: Which part of a JWT is encrypted?',
          interviewer: 'In a standard signed JWT, which statement is true?',
          options: [
            { text: 'The payload is encrypted so only the server can read it.', why: 'Wrong: a standard JWT payload is only base64url encoded, so anyone can decode it. That is why you never place secrets in it.' },
            { text: 'The payload is readable by anyone who holds the token; the signature only proves it was not modified.', why: 'Correct. Encryption is a separate standard (JWE) that this project does not use.' },
            { text: 'The signature hides the payload.', why: 'A signature authenticates data; it does not conceal it.' },
            { text: 'Only the header is signed.', why: 'The signature covers the header and the payload together.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'iax-fundamentals-3',
          kind: 'oneword',
          bridge: 'Okay. The refresh token is in a cookie. Which cookie attribute stops JavaScript from reading it?',
          interviewer: 'Which cookie attribute prevents JavaScript on the page from reading the cookie?',
          accepted: ['httponly', 'http-only', 'http only'],
          explanation: 'HttpOnly hides the cookie from document.cookie, so an XSS payload cannot read the refresh token. It does not stop the browser from sending the cookie, and it does not stop XSS from making authenticated requests while the page is open.',
        },
        {
          id: 'iax-fundamentals-4',
          kind: 'open',
          bridge: 'Pushing on that: So you are safe from XSS and CSRF?',
          interviewer: 'Explain the difference between XSS and CSRF, and whether your cookie setup protects against each.',
          modelAnswer: `XSS is attacker script running in my page, so it can do anything the page can. CSRF is a different site tricking the browser into sending a request with my cookie attached.`,
          keyPoints: [
            'XSS: attacker script in your origin; CSRF: foreign site rides your cookie',
            'httpOnly protects the cookie value, not the session while the page is open',
            'SameSite Lax blocks cross-site POSTs carrying the cookie',
            'Bearer header on the API is not auto-attached by browsers',
            'Never claim to be safe from both',
          ],
          extra: "If pushed: My setup helps with different parts. Keeping the access token in memory and the refresh token httpOnly means script cannot steal the long-lived token, but XSS can still call my API while the page is open, so I do not claim it prevents XSS damage. For CSRF, the refresh cookie is SameSite Lax, so browsers do not send it on cross-site POSTs, and CORS stops a foreign site reading responses. The access token is a bearer header, which a forged cross-site form cannot set. What I would not say is that I am safe from both. SameSite=Lax cookies are sent on top-level cross-site GET navigations but not on cross-site POST, fetch or XHR. Strict is never sent cross-site. None requires Secure and sends everywhere. XSS and CSRF are different failures: only XSS lets an attacker read page state.",
          pushbacks: [
            { challenge: "If httpOnly stops script reading the token, why do you still worry about XSS?", answer: "Because script running in my page can call my API with the user's current session, and it can read the in-memory access token. HttpOnly protects the long-lived cookie value from being copied out, which limits how long an attacker keeps access, but it does not stop actions taken while the page is open." },
          ],
        },
        {
          id: 'iax-fundamentals-5',
          kind: 'open',
          bridge: 'Say more: Why not just put the token in localStorage? Plenty of apps do.',
          interviewer: 'Many apps keep the JWT in localStorage. Why did you not?',
          modelAnswer: `localStorage is readable by any script on the page, so one XSS bug hands over a token that is good for the whole lifetime. With the access token in memory it dies on reload and lasts fifteen minutes, and the long-lived token is httpOnly, so script cannot read it.`,
          keyPoints: [
            'localStorage: any script can read a long-lived token',
            'In-memory access token plus httpOnly refresh cookie shrinks the theft window',
            'Cost: silent refresh on load, CORS credentials, cookie topology',
            'Name the cross-site cookie weakness before they do',
          ],
          extra: "If pushed: The trade-off is complexity: on every page load the app has to call the refresh endpoint to get a new access token, and I need CORS with credentials and a cookie strategy. And it only helps if the cookie actually reaches the API: my deployed app and API are on different sites, which is a weakness I know about and have not yet verified in a browser. Storage options trade off like this: localStorage is readable by any script on the origin; an in-memory variable disappears on reload and cannot be read by other tabs; an httpOnly cookie cannot be read by script but is sent automatically, which is why CSRF defences matter for it.",
          pushbacks: [
            { challenge: "Your approach adds a refresh call on every page load. Isn't localStorage simply better for users?", answer: "It is simpler and a little faster, and many apps accept that. I chose to trade one extra round trip on load for not leaving a long-lived credential where any script can read it. For an internal tool with no third-party scripts that could be a defensible call; I made the more conservative one." },
          ],
        },
      ],
      takeaway: 'Define each term in one sentence, say what it does not protect against, and never claim to be safe from XSS and CSRF at once.',
    },
    {
      id: 'iax-aws-skills',
      title: 'Which AWS services did you really use? Lambda, DynamoDB, SQS, SNS',
      level: 'core',
      setup: 'Your skills list names Lambda, DynamoDB, SQS, SNS and EventBridge. An AstriX interviewer will ask which of them are in this project. Only some are, and the honest map is precise enough to be a strength.',
      steps: [
        {
          id: 'iax-aws-skills-1',
          kind: 'open',
          interviewer: 'Which AWS services does AstriX actually use?',
          modelAnswer: `The API runs on ECS Fargate behind an Application Load Balancer, in a VPC with public subnets for the load balancer and private subnets for the tasks, and one NAT gateway for outbound traffic. Images live in ECR. The frontend is a private S3 bucket behind CloudFront, using origin access control. Secrets are SSM Parameter Store SecureStrings encrypted with a customer-managed KMS key, injected into the task definition. Logs go to CloudWatch, and IAM roles cover the tasks and a GitHub OIDC role.\n\nPostgres and Redis are not AWS resources in my Terraform: they are external managed services, with URLs in SSM. I would say that rather than imply RDS.`,
          keyPoints: [
            'Used: ECS Fargate, ALB, VPC and NAT, ECR, S3, CloudFront with OAC, SSM and KMS, CloudWatch Logs, IAM, ACM module',
            'Postgres and Redis are external to Terraform; never say RDS or ElastiCache',
            'Region us-east-1; one environment named dev',
          ],
          extra: "Region us-east-1, resource prefix astrix-dev-*, cluster astrix-dev-cluster, service astrix-dev-backend-service, container name backend, ECR repo astrix-dev-backend, S3 bucket astrix-dev-frontend, log group /ecs/astrix-dev-backend. Task size 512 CPU and 1024 MiB, desired count 2, autoscaling 1 to 4.",
        },
        {
          id: 'iax-aws-skills-2',
          kind: 'open',
          bridge: 'Your skills list also names Lambda, DynamoDB, SQS and SNS. Where are they in this project?',
          interviewer: 'Your resume skills list has Lambda, DynamoDB, SQS, SNS and EventBridge. Where are those in AstriX?',
          modelAnswer: `Mostly they are not. There is no Lambda, no EventBridge and no application database on DynamoDB. The one place DynamoDB appears is the Terraform state lock table, a table called terraform-locks, used for locking the remote state in S3. That is infrastructure plumbing, not data modelling.\n\nSNS and SQS are not in use. The IAM module has one unused sns:Publish statement, SQS appears only in a template comment, and my roadmap proposes an SQS queue with a dead-letter queue and a worker as a second ECS service for emails. So my honest position is that I have studied those services and designed where they would go, but I have not shipped them in this project.`,
          keyPoints: [
            'Lambda, EventBridge: not in the repo',
            'DynamoDB: only the Terraform state-lock table named terraform-locks',
            'SNS: one unused sns:Publish statement in the IAM module; SQS: a template comment and the roadmap only; nothing shipped',
            '[confirm: any real experience with these services outside AstriX, such as the AWS Solutions Architect study, Mercor or the ChefPulse job; say study versus shipped honestly]',
            'Consider moving unused services into a Learning line on the resume',
          ],
          extra: "Where each name appears: DynamoDB is only dynamodb_table = terraform-locks in infra/environments/dev/backend.tf; the IAM module has one unused sns:Publish statement scoped to the project prefix, and SQS appears only in a template comment; docs/ROADMAP.md proposes an SQS queue with a DLQ and a worker. There are no Lambda or EventBridge resources. [confirm: any hands-on use of these in coursework or your AWS SAA study; say study versus shipped]",
          pushbacks: [
            { challenge: "So the skills line on your resume overstates what you have done.", answer: "Partly, yes, and I would split it. ECS, S3, CloudFront, VPC and Terraform are things I used here. Lambda, SQS, SNS and DynamoDB as a data store are things I have studied and designed for but not shipped. I would change the resume to show the two groups." },
          ],
        },
        {
          id: 'iax-aws-skills-3',
          kind: 'open',
          bridge: 'Different angle: Fine. Suppose I asked you to add the queue. How would you do it?',
          interviewer: 'Design the SQS addition you described: where does it go and what can go wrong?',
          modelAnswer: `Registration and password reset send email inside the request today, and the failures are swallowed. I would move that behind a queue. The API publishes a message with the email type and user id, never a token in plain text, and a worker consumes it.\n\nThe worker would be a second ECS service from the same image running a consumer loop instead of Express. I would use a standard queue with a dead-letter queue and a redrive limit, so a poison message does not retry forever. Standard queues are at-least-once, so the worker must be idempotent, for example by keying on a message id.`,
          keyPoints: [
            'Queue the email work; keep secrets out of messages',
            'Second ECS service from the same image; DLQ with a redrive limit',
            'Standard queue is at-least-once so the consumer must be idempotent',
            'Visibility timeout must exceed job time',
            'Outbox pattern for publish-after-commit crashes',
          ],
          extra: "If pushed: What can go wrong: duplicate delivery, a visibility timeout shorter than the job, and a lost message if I publish after the database commit and crash in between. An outbox table fixes that last one. SQS standard queues are at-least-once with best-effort ordering; FIFO queues give ordering and deduplication at lower throughput. A redrive policy with maxReceiveCount moves a repeatedly failing message to the dead-letter queue. The outbox pattern writes the message to a database table in the same transaction as the business change and publishes it afterwards.",
          pushbacks: [
            { challenge: "Why not just use Lambda for the email job instead of a second ECS service?", answer: "Lambda is a reasonable choice for an isolated, bursty job like email, and I would consider it. I leaned to an ECS worker because the codebase and image already exist and I would reuse the same configuration and logging. If the worker stayed tiny and idle most of the day, Lambda with an SQS trigger would probably be cheaper and simpler to operate." },
          ],
        },
        {
          id: 'iax-aws-skills-5',
          kind: 'open',
          bridge: 'Follow-up on that, bluntly: so you list skills you have not used.',
          interviewer: 'Is it fair to say you list services on your resume that you have not shipped?',
          modelAnswer: `Partly, and I would phrase it differently. Some of the skills line is shipped experience, like ECS, S3, CloudFront, VPC and Terraform. Some of it is study and design, like SQS, SNS and Lambda, which I know conceptually; AstriX has one unused SNS publish statement and nothing that runs them.\n\nIf the role needs hands-on Lambda or DynamoDB I will ramp up, and I can show you how I learned ECS and Terraform from scratch through this project.`,
          keyPoints: [
            'Separate shipped (ECS, S3, CloudFront, VPC, Terraform) from studied (SQS, SNS, Lambda, DynamoDB as an app database)',
            'Offer the ramp-up evidence rather than defending the list',
            'Resume action: split the skills line into Used and Familiar, or drop services you cannot discuss in depth',
          ],
          extra: "A cleaner resume pattern: one line of Used in projects (ECS, S3, CloudFront, VPC, Terraform, GitHub Actions) and one of Familiar (SQS, SNS, Lambda, DynamoDB). The certification line is covered in the resume topic; keep claims there consistent with this one.",
          pushbacks: [
            { challenge: "Studying a service is not experience. Why list it?", answer: "I list it because it is relevant to the role and I can discuss it, but you are right that it is not the same as operating it, and I try to say which is which. I am glad to be judged on the services I did ship." },
          ],
        },
      ],
      takeaway: 'ECS, ALB, VPC, S3, CloudFront, SSM and KMS are shipped. DynamoDB is only the Terraform lock table. SQS and SNS are designed, not shipped. Lambda and EventBridge are absent.',
    },
    {
      id: 'iax-auth-walk',
      title: 'Walk me through authentication, end to end',
      level: 'core',
      setup: 'A senior engineer wants login to authenticated request traced through your code, then pokes at the word stateless. Your answer should name the real stores, the real checks and the real cost.',
      steps: [
        {
          id: 'iax-auth-walk-1',
          kind: 'open',
          interviewer: 'Walk me through what happens from the moment a user logs in to the moment they call a protected route.',
          modelAnswer: `The login route is rate limited, then bcrypt compares the password; if the account does not exist I still compare against a dummy hash so the timing does not reveal it. Then I create a session in Redis, a hash with the user id, user agent, IP and the hash of the refresh token, with a seven day TTL. I sign a fifteen minute access JWT and a seven day refresh JWT, both carrying the user id and session id. The refresh token goes out in an httpOnly cookie and the access token in the response body, where the SPA keeps it in memory.`,
          keyPoints: [
            'Login: rate limit, bcrypt compare, dummy hash on unknown email',
            'Session hash in Redis with 7 day TTL; refresh token stored only as a SHA-256 hash',
            'Access JWT 15 minutes in memory; refresh JWT 7 days in an httpOnly cookie',
            'authenticate: verify JWT, user from Postgres, session from Redis',
          ],
          extra: "If pushed: On every protected route, the authenticate middleware verifies the JWT, loads the user from Postgres, reads the session from Redis, and rejects if the session is missing, revoked or belongs to someone else. Redis keys: session:<id> (hash with userId, userAgent, ipAddress, isValid, refreshTokenHash, createdAt) and user:<userId>:sessions (set of session ids), both with a 7 day TTL. createSessionService writes the session first with an empty refresh hash because the session id has to exist before the token that carries it can be signed.",
          code: { lang: "typescript", caption: "backend/src/services/auth.service.ts:519-549 (braces and blank lines compressed)", source: "export const authenticateAccessTokenService = async (accessToken: string) => {\n  const result = verifyJwtToken<TokenPayload>(accessToken, accessTokenSignOptions.secret);\n  if (!result.valid) throw new UnauthorizedException(result.error);\n  const { userId, sessionId } = result.payload;\n\n  const [user] = await db.select().from(users).where(eq(users.id, userId));\n  if (!user) throw new UnauthorizedException(\"User not found\");\n  if (!user.isActive) throw new UnauthorizedException(\"User is not active\");\n\n  const session = await getSession(sessionId);\n  if (!session) throw new UnauthorizedException(\"Session not found\");\n  if (session.isValid !== \"1\") throw new UnauthorizedException(\"Session has been revoked\");\n  if (session.userId !== userId) throw new UnauthorizedException(\"Invalid Session\");\n  return { userId, sessionId };\n};" },
        },
        {
          id: 'iax-auth-walk-2',
          kind: 'open',
          bridge: 'Now be specific: JWTs are supposed to be stateless. You just described a database read and a Redis read on every request.',
          interviewer: 'If you check Postgres and Redis on every request, in what sense is it still a JWT design?',
          modelAnswer: `You are right that it is not stateless, and that is deliberate. A pure stateless JWT cannot be revoked before it expires, so a stolen token works for its whole life. I wanted logout, log out everywhere and password change to take effect immediately, so the JWT carries a session id and the server keeps an allowlist in Redis.\n\nWhat the JWT still gives me is a cheap, CPU-only rejection of garbage and expired tokens before I touch any store. The honest cost is one Postgres read and one Redis read per request, which is most of the statelessness benefit gone, and it makes Redis a hard dependency of every request.`,
          keyPoints: [
            'Deliberate trade: instant revocation over statelessness',
            'Redis session is an allowlist: no session means deny',
            'JWT still gives cheap rejection of bad or expired tokens',
            'Cost: two reads per request and Redis on the hot path',
          ],
          extra: "Latency cost per authenticated request: one Postgres primary-key read, one Redis HGETALL, and for most handlers two more Postgres reads to resolve the workspace role. The cacheAside helper in services/redis/cache.ts exists but nothing calls it.",
          pushbacks: [
            { challenge: "If you hit two datastores per request, you have thrown away the point of JWTs. Why not just use sessions?", answer: "I agree it is close to a server session in cost, and I said a cookie session would be defensible. What I kept from the JWT is the cheap CPU-only rejection of bad tokens and a clean split between access and refresh credentials. I would not defend it as the optimal design for this app, only as one I understand end to end." },
          ],
        },
        {
          id: 'iax-auth-walk-3',
          kind: 'open',
          bridge: 'Let me test that: Then why have a JWT at all? Just use an opaque session id.',
          interviewer: 'Then why not drop the JWT and use an opaque session id in a cookie?',
          modelAnswer: `That would be simpler and arguably a better fit for a single first-party app, and I should say so. An opaque session id plus a server-side lookup does what I do, with fewer moving parts and no token-parsing mistakes.\n\nI chose the JWT pair because I wanted to understand and build the access and refresh pattern that most API-first systems use, and it leaves a clean path to validating the access token without a lookup if I ever needed to scale reads. But for this app today, a cookie session would be a defensible, simpler design.`,
          keyPoints: [
            'Concede that opaque sessions are simpler and defensible here',
            'Reason for the JWT pair: the access/refresh pattern and a path to lookup-free validation',
            'Cookie-only sessions need CSRF defence on all routes',
          ],
          extra: "If pushed: with sessions I would still need CSRF protection for the cookie on every route, which the bearer header design avoids. A cookie-only session design still needs CSRF defence on every state-changing route because the browser attaches the cookie automatically; a bearer header design avoids that for the API but pushes the token into JavaScript memory.",
        },
        {
          id: 'iax-auth-walk-4',
          kind: 'oneword',
          bridge: 'Small check on how you store the refresh token.',
          interviewer: 'Which hash function do you use on the refresh token before storing it in the session (one word, with hyphen if needed)?',
          accepted: ['sha-256', 'sha256', 'sha 256'],
          explanation: 'The refresh token is hashed with SHA-256 and only the hash is stored in the session. Because a refresh token cannot be guessed (it carries a 256-bit HMAC signature), a fast hash is fine; bcrypt is for low-entropy human passwords where slowness defends against guessing.',
        },
        {
          id: 'iax-auth-walk-5',
          kind: 'open',
          bridge: 'Next: You use HS256 and two secrets. Is that a problem?',
          interviewer: 'You signed with HS256. What are the consequences, and why two secrets?',
          modelAnswer: `HS256 is a symmetric signature, so any service that can verify a token can also forge one. That is fine while a single backend both issues and verifies tokens, as here. If other services needed to verify my tokens I would move to an asymmetric algorithm such as RS256 or EdDSA, where only the issuer holds the private key.`,
          keyPoints: [
            'HS256 symmetric: verifier can forge; fine for one issuer and verifier',
            'Asymmetric (RS256/EdDSA) when other services verify',
            'Separate secrets keep token types from being interchanged',
            'Algorithm and audience pinned on verify; no alg downgrade',
            '[confirm: that deployed secrets are long random values from SSM, not the example placeholders]',
          ],
          extra: "If pushed: Two secrets so that an access token can never be accepted as a refresh token or the other way round. I also pin the algorithm on verify and the audience, so the attacker cannot downgrade to none or switch algorithms. The operational need is that both secrets are long and random; my example env values are placeholders that must be rotated before real use. The verify call passes algorithms: [HS256] and audience: [user]. Pinning algorithms prevents the classic alg none and RS-to-HS confusion attacks. Both secrets come from SSM at runtime; the example env file values are placeholders that must not be used.",
          pushbacks: [
            { challenge: "HS256 with a shared secret means anyone who can verify can mint tokens. Isn't that a design flaw?", answer: "It would be if more than one service verified tokens. Here a single backend both issues and verifies, so the shared secret never leaves it. If another service needed to verify, I would switch to an asymmetric algorithm so only the issuer holds the private key." },
          ],
          code: { lang: "typescript", caption: "backend/src/utils/jwt.ts:37-41", source: "const payload = jwt.verify(token, secret, {\n  audience: [\"user\"],\n  algorithms: [\"HS256\"],\n  ...options,\n}) as T;" },
        },
      ],
      takeaway: 'Name the real checks, concede that it is not stateless, and say it is a deliberate trade for instant revocation.',
    },
    {
      id: 'iax-refresh',
      title: 'Refresh-token rotation and reuse detection',
      level: 'deep',
      setup: 'Your resume claims refresh-token rotation and reuse detection. A sceptical staff engineer wants the exact mechanism, the race it prevents, and the case where your own app trips it.',
      steps: [
        {
          id: 'iax-refresh-1',
          kind: 'open',
          interviewer: 'Explain refresh-token rotation and how you detect reuse.',
          modelAnswer: `Every refresh issues a new refresh token and the old one stops working. I store only the SHA-256 hash of the current refresh token in the session in Redis. When a refresh arrives, I verify the JWT, load the session, then hash the presented token and compare it to the stored hash. If it matches, I swap in the hash of the new token. If the signature is valid but the hash does not match, that token was already rotated, which means two parties hold tokens for one session, so I delete the whole session and the user has to log in again.`,
          keyPoints: [
            'Single-use refresh token; only its SHA-256 hash is stored in the Redis session',
            'Valid signature but hash mismatch means reuse; the whole session is invalidated',
            'Detection works whichever party refreshes second',
          ],
          extra: "If pushed: The point of killing the whole session is that a thief using a stolen token will either get caught immediately by the real user's next refresh, or catch the user out. Flow in refreshAccessTokenService: verify refresh JWT, load session, check isValid, sign new pair, run the Lua compare-and-rotate with the hash of the presented token, then on reused delete the session and throw, on invalid throw 401.",
          code: { lang: "typescript", caption: "backend/src/services/auth.service.ts:332-345", source: "const outcome = await compareAndRotateSessionToken(\n  sessionId,\n  hashToken(refreshToken),\n  hashToken(rotatedRefreshToken)\n);\nif (outcome === \"reused\") {\n  await invalidateSession(sessionId, userId);\n  throw new UnauthorizedException(\"Refresh token reuse detected. Please log in again.\");\n}\nif (outcome === \"invalid\") {\n  throw new UnauthorizedException(\"Session expired or invalid\");\n}" },
        },
        {
          id: 'iax-refresh-2',
          kind: 'open',
          bridge: 'Okay. What stops two concurrent requests with the same token both succeeding?',
          interviewer: 'Two requests arrive with the same refresh token at the same instant. What stops both from succeeding?',
          modelAnswer: `The compare and the swap happen inside one Lua script, and Redis runs a script as a single atomic unit, nothing interleaves. The script checks the session is still valid, compares the stored hash to the presented hash, and if they match it writes the new hash and refreshes the TTL, returning rotated, reused or invalid.\n\nIf I did it as a read then a write, both requests could read the old hash, both pass the check, and both get a valid new token, which defeats single use.`,
          keyPoints: [
            'Lua compare-and-swap is atomic in Redis; the outcomes are rotated, reused, invalid',
            'Read-then-write has a race that defeats single use',
            'Lua versus WATCH/MULTI: one round trip, no retries',
            'EXPIRE inside the script keeps rotation and TTL refresh atomic',
          ],
          extra: "If pushed: I picked Lua over WATCH and MULTI because it is one round trip with no retry loop, and it only touches one key so it would be fine on a Redis cluster. Redis executes a Lua script as a single command, so no other command interleaves. EXPIRE inside the script keeps rotation and TTL refresh atomic. Redis Cluster would require every key a script touches to hash to the same slot; this script touches one key.",
          pushbacks: [
            { challenge: "Lua scripts in Redis are a maintenance burden. Why not use a Postgres transaction with SELECT FOR UPDATE?", answer: "That would also be correct, and it would remove Redis from the rotation path. I chose Redis because the session already lives there and the compare and swap is one round trip. The cost is a script I have to test, which I do against a real Redis. If I moved sessions into Postgres, row locking would be the natural replacement." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/redis/session.service.ts:66-72", source: "const COMPARE_AND_ROTATE = `\nif redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end\nif redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end\nredis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])\nredis.call('EXPIRE', KEYS[1], ARGV[3])\nreturn 'rotated'\n`;" },
        },
        {
          id: 'iax-refresh-3',
          kind: 'open',
          bridge: 'Pushing on that: Your own frontend might send two refreshes at once. What happens then?',
          interviewer: 'A user has two tabs open and both refresh at the same moment. What happens?',
          modelAnswer: `Both tabs send the same cookie. One wins and rotates. The other arrives a moment later carrying the old token, so my script sees a hash mismatch, treats it as reuse and destroys the session, which logs the user out of everything. That is a real false positive in my design: there is no grace window.\n\nInside one tab it is fine, because the axios interceptor is single-flight, so five parallel 401s trigger one refresh. Across tabs it is not.`,
          keyPoints: [
            'Two tabs: one wins, the other looks like a replay, so the session dies for both',
            'Single-flight interceptor protects within a tab only',
            'Fix: short overlap window for the previous hash, or a lock; not built',
            'Detection sensitivity versus false logouts is the trade-off',
          ],
          extra: "If pushed: The fix is a short overlap: keep the previous hash for a few seconds and accept it once, or a per-session lock. That trades a little detection sensitivity for far fewer false logouts. I have not built it, and I would say so. Common mitigations for the two-tab case: a short grace window that accepts the previous token once, a per-session lock, or coordinating tabs with a BroadcastChannel or navigator.locks so only one tab refreshes.",
          pushbacks: [
            { challenge: "So your own security feature logs out legitimate users. Is it production ready?", answer: "It is safe but not smooth: the failure direction is a logout, not an exposure. I would not call it finished. A grace window of a few seconds, or a browser lock so one tab refreshes, removes most false positives, and that is the next change I would make." },
          ],
        },
        {
          id: 'iax-refresh-4',
          kind: 'code-fill',
          bridge: 'Show me you can write the check.',
          interviewer: 'Fill in the two return values of this rotation script.',
          lang: 'typescript',
          template: `const COMPARE_AND_ROTATE = \`
if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return '___' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return '___' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'rotated'
\`;`,
          blanks: [['invalid'], ['reused']],
          explanation: 'The first check returns invalid when the session was revoked; the second returns reused when the presented hash is not the current one. The service treats reused by deleting the session and treats invalid as a plain 401. They are separate outcomes because only reuse implies a possible theft.',
        },
        {
          id: 'iax-refresh-5',
          kind: 'open',
          bridge: 'Say more: How do you know it works? And what does it not protect against?',
          interviewer: 'How do you know reuse detection works, and what attack does it not stop?',
          modelAnswer: `I test it against a real Redis in a container, not a mock: refresh once, then present the old token and assert the session is gone and the new token also fails. I also have a test that two concurrent refreshes with the same token produce exactly one success.`,
          keyPoints: [
            'Tests run against real Redis; including a concurrent-refresh test',
            'Does not stop use of a stolen current token before the owner refreshes',
            'Access token theft is bounded by 15 minutes and session revocation',
            '[confirm: the exact names of the integration tests you are happy to quote]',
          ],
          extra: "If pushed: What it does not stop: a thief who steals the current token and uses it before the real user refreshes again. They hold a valid token and I cannot tell them apart until a second party refreshes. It also does nothing about an attacker who steals the access token within its fifteen minutes. The mitigation is the short lifetime and server-side revocation. One more honest note: the stored hash is of the whole token string, so single use depends on exact string equality. A concurrency test: fire two refresh calls with the same cookie using Promise.all and assert exactly one 200. Tests are in the integration folder against real Redis. [confirm: the exact test names before quoting them]",
          pushbacks: [
            { challenge: "You say theft is detected. But if the thief refreshes first, the real user is the one who gets logged out. That is not protection.", answer: "You are right that the thief can go first, and then the user is the one who is logged out. The protection is that the stolen token only keeps working until the next refresh by either party, then the session dies for both, and the user logging in again ends the thief's access. It limits the window; it does not prevent the theft." },
          ],
        },
      ],
      takeaway: 'Single use comes from storing a hash and swapping it atomically; reuse kills the session; the two-tab false positive is the weakness you volunteer.',
    },
    {
      id: 'iax-debug-jti',
      title: 'Debug: the test that only passes with a 1.1 second sleep',
      level: 'deep',
      setup: 'Your reuse-detection test only passes if it sleeps 1.1 seconds between two refreshes. Remove the sleep and the test fails. A reviewer asks whether the test or the code is wrong.',
      steps: [
        {
          id: 'iax-debug-jti-1',
          kind: 'open',
          interviewer: 'A test passes only with a 1100 millisecond sleep between two refreshes. Why would timing matter to token rotation?',
          modelAnswer: `A sleep in a test is a smell, so I would look at what the sleep is hiding. My refresh tokens carry only the user id, the session id, and the issued-at time, and iat has one second resolution. HS256 signing is deterministic. So two refreshes in the same second produce a byte-identical token: the new hash equals the old hash, and the rotation is a no-op.\n\nThat means the old token still works, so single use is not actually enforced inside a one-second window, and the sleep just pushes the test past the boundary. The test was masking a real gap.`,
          keyPoints: [
            'iat has 1 s resolution; HMAC is deterministic; no jti in the claims',
            'Same-second refresh gives an identical token, so rotation is a no-op',
            'The sleep hides a real gap in single-use enforcement',
            'Fix: jwtid with a random UUID per refresh token',
          ],
          extra: "If pushed: The fix is a unique jti claim on every refresh token, a random UUID, so no two tokens are ever identical. Two refresh tokens signed with the same secret, claims and iat second are byte-identical because HMAC is deterministic. Registered claims: jti is the JWT ID. In the current repo signJwtToken does not set jwtid, so this gap is open.",
          code: { lang: "typescript", caption: "backend/src/utils/jwt.ts:23-29 (last line is a note, not repo code)", source: "export const signJwtToken = <T extends object>(payload: T, options = accessTokenSignOptions): string => {\n  const { secret, ...opts } = options;\n  return jwt.sign(payload, secret, { ...defaults, ...opts });\n};\n// no jwtid: two tokens with the same payload in the same second are identical" },
        },
        {
          id: 'iax-debug-jti-2',
          kind: 'code-bug',
          bridge: 'A teammate patched it. Review the patch.',
          interviewer: 'This patch gives every token a jti. It does not fully fix the problem. Which line is wrong?',
          code: {
            lang: 'typescript',
            caption: 'A teammate patch: a jti on every refresh token.',
            source: `export const signRefreshToken = (userId: string, sessionId: string) =>
  jwt.sign({ userId, sessionId }, REFRESH_SECRET, {
    algorithm: "HS256",
    expiresIn: "7d",
    jwtid: sessionId,
  });`,
          },
          bugLines: [5],
          explanation: 'The jti is the session id, which is identical for every token in the session, so two refreshes in the same second are still byte-identical. The jti must be unique per token, for example randomUUID().',
          fixedSource: `    jwtid: randomUUID(),`,
        },
        {
          id: 'iax-debug-jti-4',
          kind: 'open',
          bridge: 'Different angle: How do you prove the fix, and what does the test look like before you change the code?',
          interviewer: 'Following your process, what is the first thing you write?',
          modelAnswer: `The failing test first. I create a session, refresh twice in a row with no sleep, and assert two things: the two rotated tokens differ, and the original token is rejected on its second use. Before the fix the first refresh returns a byte-identical token inside the same second, so the stored hash does not change and the test fails for the right reason. Then I add the jti and watch it go green.`,
          keyPoints: [
            'Failing test first: two quick refreshes must produce different tokens',
            'Assert the original token is rejected afterwards',
            'Delete the sleep once the fix lands',
            'Status today: signJwtToken in backend/src/utils/jwt.ts sets no jwtid, so the fix is designed but not in the repo; say found and designed, not shipped',
          ],
          extra: "If pushed: I would also delete the 1100 millisecond sleep from the existing test, because the sleep is what hid the bug. If it passes without it, the fix is real and the suite is faster. If pushed: I would run it a few hundred times to be sure it is not flaky. The test change: assert rotated1 !== rotated2 and that presenting the first token after the second refresh yields reuse. With jwtid: randomUUID() each token differs even within a millisecond.",
          pushbacks: [
            { challenge: "A failing test that depends on timing will be flaky. How do you make this one deterministic?", answer: "By not depending on time at all: the test calls refresh twice back to back and asserts the two tokens differ. Before the fix that fails reliably, because same-second tokens are identical, and after the fix it passes every time because the jti is random. I would also run it a few hundred times in a loop to be sure." },
          ],
        },
        {
          id: 'iax-debug-jti-5',
          kind: 'open',
          bridge: 'Now be specific: Could this have been security-relevant, or just a test problem?',
          interviewer: 'Is this a vulnerability or just a test quirk?',
          modelAnswer: `Mostly a correctness gap with a narrow security edge. If a thief and the real user both refresh with the same token inside the same second, both receive the identical new token and the system sees no reuse. After that second the normal protection applies.\n\nSo I would not call it exploitable on its own; it weakens a guarantee I advertise, which is single use. I would say it plainly: I found it because a test needed a sleep, and the lesson is to treat a sleep as a signal, not a fix.`,
          keyPoints: [
            'Narrow window: same-second duplicate refresh goes undetected',
            'Weakens the single-use guarantee; not independently exploitable',
            'Lesson: a sleep in a test is a smell to investigate',
          ],
          extra: "Severity framing: confidentiality is not affected and no new access is granted; the guarantee weakened is single use inside one second. Low severity, but it is the kind of finding that shows why tests with sleeps deserve suspicion.",
        },
      ],
      takeaway: 'A sleep in a test hid a deterministic-signature collision: same second, same claims, same token. A unique jti per token fixes it.',
    },
    {
      id: 'iax-oauth',
      title: 'Google OAuth with CSRF state: what it protects and what it skips',
      level: 'core',
      setup: 'Your resume says Google OAuth 2.0 with CSRF state validation. An engineer who knows OAuth asks you to walk the flow and then to name what you left out.',
      steps: [
        {
          id: 'iax-oauth-1',
          kind: 'open',
          interviewer: 'Walk me through your Google sign-in flow.',
          modelAnswer: `It is a manual OAuth 2.0 authorization code flow with no Passport. The start route generates a random state value and stores it in a ten minute httpOnly, SameSite Lax cookie, then redirects the user to Google with the client id, the redirect URI, the code response type, the profile and email scope, and that state.`,
          keyPoints: [
            'Server-side authorization code flow, hand-written',
            'State: random value in a 10-minute httpOnly SameSite Lax cookie, compared on callback, then cleared',
            'Code exchanged server-side with the client secret; identity from userinfo',
            'The SPA gets its access token via /auth/refresh after the redirect',
          ],
          extra: "If pushed: Google sends the user back with a code and the state. I check that the state in the query equals the cookie, otherwise I return 401. Then the backend exchanges the code for tokens at Google's token endpoint using the client secret, calls the userinfo endpoint, and gets the subject id, email and whether the email is verified. I create a session, set my refresh cookie and redirect the browser to the app, which then gets an access token through the refresh endpoint. Scopes requested are profile and email, not openid, so identity comes from the userinfo endpoint rather than an id_token. The state cookie is httpOnly, Secure outside development, SameSite Lax, 10 minutes. In production the redirect target is FRONTEND_ORIGIN, which breaks if that variable holds several origins.",
          code: { lang: "typescript", caption: "backend/src/routes/auth.route.ts:66-77", source: "authRoutes.get(\"/google\", oauthLimiter, (req, res) => {\n  const state = generateGoogleOAuthState();\n\n  res.cookie(\"google_oauth_state\", state, {\n    httpOnly: true,\n    secure: config.NODE_ENV !== \"development\",\n    sameSite: \"lax\",\n    maxAge: 10 * 60 * 1000,\n  });\n\n  res.redirect(getGoogleAuthorizationUrl(state));\n});" },
        },
        {
          id: 'iax-oauth-2',
          kind: 'open',
          bridge: 'Let me test that: What attack does the state parameter stop?',
          interviewer: 'What exactly is the state parameter protecting against?',
          modelAnswer: `Login CSRF. Without state, an attacker could start an OAuth flow with their own Google account, get a code, and trick my user's browser into hitting my callback with the attacker's code. The user would end up signed in as the attacker, and anything they then enter lands in the attacker's account.\n\nState ties the response to the browser that started the flow: the value only my server set in that browser's cookie must match what comes back in the query. An attacker cannot set that cookie in the victim's browser, so a forged callback fails the check.`,
          keyPoints: [
            'Login CSRF: the victim is signed in as the attacker',
            'State binds the callback to the browser that started the flow',
            'The attacker cannot set the state cookie in the victim browser',
          ],
          extra: "Login CSRF is different from classic CSRF: the attacker does not act as the victim, they make the victim act as the attacker. OAuth 2.0 describes state as the CSRF defence for the redirect; PKCE gives the same binding through the code verifier.",
          pushbacks: [
            { challenge: "If state is only compared with a cookie, couldn't an attacker who controls a subdomain set that cookie?", answer: "In principle yes: a related subdomain can sometimes set cookies for the parent. That is a reason to avoid sharing a parent domain with untrusted subdomains and to add PKCE, where the verifier is bound to the code exchange itself. With my current single-origin setup the risk is low but not zero." },
          ],
        },
        {
          id: 'iax-oauth-3',
          kind: 'mcq',
          bridge: 'Next: A detail on the cookie.',
          interviewer: 'Why is the state cookie SameSite=Lax rather than Strict?',
          options: [
            { text: 'Strict is deprecated.', why: 'Strict is valid; it just does not fit this flow.' },
            { text: 'Lax encrypts the cookie.', why: 'SameSite has nothing to do with encryption.' },
            { text: 'The callback is a cross-site top-level GET navigation from accounts.google.com. Lax sends the cookie on that; Strict would not, so the check would always fail.', why: 'Correct: Lax allows cookies on top-level cross-site GET navigations.' },
            { text: 'Lax lets JavaScript read the cookie.', why: 'Readability is controlled by HttpOnly.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'iax-oauth-4',
          kind: 'code-fill',
          bridge: 'Write the check.',
          interviewer: 'Fill in the state check in the callback.',
          lang: 'typescript',
          template: `const storedState = req.cookies.google_oauth_state;
if (!storedState || storedState ___ state) {
  throw new UnauthorizedException("Invalid OAuth state");
}
res.___("google_oauth_state");`,
          blanks: [['!=='], ['clearCookie']],
          explanation: 'The query state must equal the cookie, otherwise reject with 401. The cookie is cleared immediately so the state is single use. The comparison is not constant-time, which is acceptable for a short-lived single-use random value.',
        },
        {
          id: 'iax-oauth-5',
          kind: 'open',
          bridge: 'Okay. What did you leave out, and what about account linking?',
          interviewer: 'What does your OAuth implementation not do, and how do you handle a Google login that matches an existing email account?',
          modelAnswer: `Gaps first: no PKCE, no nonce, and I take identity from the userinfo endpoint rather than verifying an id_token. That is acceptable because the code is exchanged server-side with my client secret over TLS, but current guidance recommends PKCE even for confidential clients, so I would add it. I would also add a timeout on the calls to Google.`,
          keyPoints: [
            'Missing: PKCE, nonce, id_token verification, timeout on the Google calls',
            'Identity is (provider, sub), not email',
            'Linking requires email_verified; an unverified existing account is reclaimed and its sessions wiped',
            'Unique index on (provider, provider_id) prevents double-linking',
          ],
          extra: "If pushed: On linking: identity is keyed on provider plus the Google subject, not email. Auto-linking to an existing email account is where pre-hijacking attacks live, so I only link when Google says the email is verified, and if the existing account was never verified I wipe its password and sessions, so a squatter who pre-registered the victim's address loses access. The reclaim rule in loginOrCreateAccountService: if an existing account with the same email was never verified and Google says the email is verified, the unverified account's password and sessions are wiped before linking. This closes the pre-hijacking attack where an attacker registers a victim's email first.",
          pushbacks: [
            { challenge: "Auto-linking by email at all is dangerous. Why not require a manual link after login?", answer: "That is the safest design, and I considered it. I allowed automatic linking only when Google asserts the email is verified, and I handle the pre-registered-account case by wiping it. If this protected anything sensitive I would require the user to sign in with the existing method first and confirm the link." },
          ],
        },
      ],
      takeaway: 'State stops login CSRF; Lax makes it work on the redirect. Volunteer PKCE and id_token verification as the next hardening step.',
    },
    {
      id: 'iax-passwords',
      title: 'Passwords, bcrypt, enumeration and reset tokens',
      level: 'core',
      setup: 'A security-minded interviewer starts with how passwords are stored and walks toward account enumeration and password reset.',
      steps: [
        {
          id: 'iax-passwords-1',
          kind: 'open',
          interviewer: 'How do you store passwords, and why that way?',
          modelAnswer: `I store a bcrypt hash with cost factor 10, never the password. Bcrypt is deliberately slow and salted, with the salt stored inside the hash string, so a stolen database cannot be cracked quickly and two users with the same password get different hashes. Login recomputes the comparison with the library's compare function.\n\nI would note that ten is the library default and I did not tune it. I would benchmark and pick the cost so a hash takes a few hundred milliseconds on production hardware, or move to argon2id, which OWASP currently recommends first.`,
          keyPoints: [
            'bcrypt cost 10, salt inside the hash, slow by design',
            'Cost is the default and untuned: benchmark on production hardware',
            'Argon2id is the current OWASP first choice',
            'Library in use is bcryptjs, pure JavaScript',
          ],
          extra: "bcrypt truncates input at 72 bytes, which is why a maximum length should be set rather than unlimited. Cost 10 means 2^10 rounds. OWASP lists Argon2id first, then scrypt, then bcrypt with cost 10 or more. The library is bcryptjs, a pure JavaScript implementation that is slower than native bcrypt.",
          pushbacks: [
            { challenge: "Cost 10 is the library default and weak today. Why didn't you tune it?", answer: "I did not, and I said so. I would benchmark on the production task size, aim for a few hundred milliseconds per hash, and weigh that against Fargate CPU, since bcryptjs is slower than native bcrypt. Moving to Argon2id is the other option. Both are changes I would make before real users." },
          ],
          code: { lang: "typescript", caption: "backend/src/utils/bcrypt.ts", source: "import bcrypt from \"bcryptjs\";\n\nexport const hashValue = async (value: string, saltRounds: number = 10) =>\n  await bcrypt.hash(value, saltRounds);\n\nexport const compareValue = async (value: string, hashedValue: string) =>\n  await bcrypt.compare(value, hashedValue);" },
        },
        {
          id: 'iax-passwords-2',
          kind: 'open',
          bridge: 'Pushing on that: What does the login endpoint do for an email that does not exist?',
          interviewer: 'How do you prevent someone using your login form to discover which emails are registered?',
          modelAnswer: `Two things. The response is the same in both cases: a 401 with the same message, invalid email or password, so the status and body do not reveal it. And the timing is equalised: when the account does not exist I still run a bcrypt comparison against a precomputed dummy hash, so both branches burn the same cost-ten time.\n\nThe forgot-password endpoint also returns the same outcome whether or not the account exists. I would add the honest caveat that that route still sends an email inline for existing accounts, so its timing can leak; moving the send to a queue would close that.`,
          keyPoints: [
            'Same status and message on both branches',
            'Dummy bcrypt hash to equalise timing',
            'Forgot-password returns the same result; the inline email send is a remaining timing side channel',
            'Register can still reveal existence by returning email already exists: usual trade-off with usability',
          ],
          extra: "Register still returns Email already exists, which reveals registration; that is a common usability trade-off, mitigated by the rate limiter. The login limiter counts only failures (skipSuccessfulRequests).",
          pushbacks: [
            { challenge: "Equalising timing by hashing a dummy value costs CPU and attackers can still measure. Is it worth it?", answer: "It removes the cheap, large difference between a bcrypt compare and no compare, which is the signal an attacker would use. It does not remove all noise, and combined with the failure-counting limiter it makes enumeration impractical rather than impossible. I would call it a mitigation, not a guarantee." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/auth.service.ts:154-173 (trimmed)", source: "const DUMMY_PASSWORD_HASH =\n  \"$2b$10$uoY4NVy6Uns2Luc7jnt9P.hOJUVlz40gP0G0Aunbvk.3vZ3w642ei\";\n\nif (!account) {\n  await compareValue(password, DUMMY_PASSWORD_HASH);\n  throw new UnauthorizedException(\"Invalid email or password\");\n}" },
        },
        {
          id: 'iax-passwords-3',
          kind: 'open',
          bridge: 'Say more: You hash refresh tokens with SHA-256 but passwords with bcrypt. Why the difference?',
          interviewer: 'Why is SHA-256 acceptable for a refresh token when you need bcrypt for a password?',
          modelAnswer: `It comes down to entropy. A password is chosen by a human, low entropy, so an attacker with the hash can guess billions of candidates a second against a fast hash. Bcrypt's slowness makes each guess expensive.\n\nA refresh token carries a 256-bit HMAC signature that nobody without my secret can forge, so guessing one is infeasible however fast the hash is. I only hash it so that a read of Redis does not hand out working tokens. Password reset tokens are the same idea with different entropy: thirty-two random bytes, stored as a SHA-256 hash.`,
          keyPoints: [
            'Passwords: low entropy, need a slow hash; tokens: unguessable (HMAC signature or 32 random bytes), a fast hash is fine',
            'The hash protects against a leaked Redis read, not against brute force',
            'Reset tokens: 32 random bytes, stored hashed, single-use via GETDEL',
          ],
          extra: "Reset flow: forgot-password stores SHA-256(token) in Redis with a TTL (30 minutes), one live token per user; reset consumes it with GETDEL, updates the password hash, and invalidates all sessions. Email verification tokens use the same mechanism with a 24 hour TTL.",
          pushbacks: [
            { challenge: "You say a fast hash is fine, but an attacker with the Redis dump could still try tokens offline.", answer: "They could try, but a reset token is 32 random bytes, so there is nothing to guess; the search space is 2^256. The hash is there so a read of the dump does not give them a usable link, and the tokens also expire in minutes. For low-entropy secrets I would not make that argument." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/auth.service.ts:56-57, 394-407 (trimmed)", source: "const hashToken = (rawToken: string): string =>\n  crypto.createHash(\"sha256\").update(rawToken).digest(\"hex\");\n\n// reset request\nconst rawToken = crypto.randomBytes(32).toString(\"hex\");\nawait storeToken(\"pwreset\", hashToken(rawToken), user.id, ttlSecondsUntil(config.PASSWORD_RESET_TOKEN_EXPIRES_IN));\n\n// reset consume\nconst userId = await consumeToken(\"pwreset\", hashToken(rawToken));" },
        },
        {
          id: 'iax-passwords-4',
          kind: 'mcq',
          bridge: 'Walk me through reset.',
          interviewer: 'Which description of the password-reset token handling is correct?',
          options: [
            { text: 'The raw token is stored in Redis and compared on use.', why: 'The raw token is never stored; a leak of Redis would hand out working reset links.' },
            { text: 'The token is stored in Postgres and deleted nightly.', why: 'Reset tokens live in Redis with a TTL, not in Postgres.' },
            { text: 'The token is a JWT that stays valid until it expires.', why: 'It is a random value, not a JWT, and it is single use.' },
            { text: 'The raw token is emailed; only its SHA-256 hash is stored in Redis with a TTL; it is consumed with GETDEL so it works once, and a successful reset invalidates all of the user\'s sessions.', why: 'Correct. A newer request also replaces the previous token for that user.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'iax-passwords-5',
          kind: 'open',
          bridge: 'What if the server crashes in the middle of a reset?',
          interviewer: 'The password is updated, then the process dies before sessions are revoked. What state are you in?',
          modelAnswer: `The token is already consumed, the new password is saved, but the attacker's old sessions are still alive. That defeats the point of a reset after a compromise, and it is a real gap because the Postgres update and the Redis revocation are two separate writes with no transaction between them.\n\nThe robust fix is to make Postgres the second line of revocation: a sessions-valid-after timestamp on the user row, set in the same transaction as the password change. The authenticate middleware already loads the user, so it can reject any session created before that timestamp. Then revoke-all is one atomic update that cannot miss a session.`,
          keyPoints: [
            'Two stores, no shared transaction: crash window between password write and session revoke',
            'Fix: sessionsValidAfter on users, bumped with the password change, checked in the middleware',
            'Alternative: an outbox row and a retrying worker',
          ],
          extra: "Postgres and Redis cannot share a transaction, so any flow touching both has a crash window. The two options are idempotent retries with an outbox, or making Postgres the source of truth for revocation via a timestamp the middleware checks.",
          pushbacks: [
            { challenge: "A crash in that window is rare. Is this worth engineering around?", answer: "For most requests no, but this is the reset-after-compromise path, which is the one moment a user expects revocation to work. A sessions-valid-after column is a small change, so I think it is worth it there, and I would measure nothing before doing it because the failure is hard to observe." },
          ],
        },
      ],
      takeaway: 'bcrypt for low-entropy secrets, SHA-256 for high-entropy tokens, same answer on both login branches, and know the crash window between your two stores.',
    },
    {
      id: 'iax-debug-redis-blip',
      title: 'Debug: a two minute Redis blip logged everyone out',
      level: 'deep',
      setup: 'Found by reading the code, not by a real outage: if Redis were unreachable for about two minutes, users would be sent to the sign-in page even though their sessions were never deleted. You have the refresh controller and no stack trace.',
      steps: [
        {
          id: 'iax-debug-redis-blip-1',
          kind: 'open',
          interviewer: 'Suppose Redis blips for two minutes and afterwards users are logged out even though the sessions are intact. Where would you look first?',
          modelAnswer: `The refresh controller. If it wraps the call in a catch-all that clears the cookie and returns 401 for any error, then during the outage the session lookup fails with a connection error, not an auth failure, and the controller still treats it as one. The refresh cookie is cleared, the SPA's interceptor sees a 401 from the refresh endpoint, clears its auth state and redirects to sign-in. By the time Redis is back the cookie is gone.\n\nThe fix is to translate only an unauthorised error into 401 plus a cookie clear, and let infrastructure errors become a 503 without touching the cookie.`,
          keyPoints: [
            'A catch-all clears the cookie on any error',
            'A dependency failure was reported as an invalid token',
            'The interceptor clears auth and redirects once refresh returns 401',
            'Fix: only auth failures clear the cookie; others return 503',
          ],
          extra: "Express 4 does not catch rejected promises from async handlers, so the project wraps handlers in asyncHandler; an error from Redis arrives in the controller's catch as a connection error, not an UnauthorizedException.",
        },
        {
          id: 'iax-debug-redis-blip-2',
          kind: 'code-bug',
          bridge: 'Different angle: Here is the handler. Point at the lines.',
          interviewer: 'Which lines cause the logout during an outage?',
          code: {
            lang: 'typescript',
            caption: 'The shape of the refresh controller catch block.',
            source: `try {
  const tokens = await refreshAccessTokenService(refreshToken);
  setRefreshTokenCookie(res, tokens.refreshToken);
  return res.status(200).json({ access_token: tokens.accessToken });
} catch (error) {
  clearRefreshTokenCookie(res);
  return res.status(401).json({ message: error instanceof Error ? error.message : "Invalid refresh token" });
}`,
          },
          bugLines: [6, 7],
          explanation: 'Line 6 clears the cookie for every error, including infrastructure errors, and line 7 reports every failure as 401 with the raw error message. Only genuine auth failures should clear the cookie; other errors should return 503 and leave it alone.',
          fixedSource: `} catch (error) {
  if (error instanceof UnauthorizedException) {
    clearRefreshTokenCookie(res);
    return res.status(401).json({ message: error.message });
  }
  return res.status(503).json({ message: "Service temporarily unavailable" });
}`,
        },
        {
          id: 'iax-debug-redis-blip-3',
          kind: 'mcq',
          bridge: 'Now be specific: Choose the response.',
          interviewer: 'What should the refresh endpoint return when Redis cannot be reached?',
          options: [
            { text: '503 and leave the cookie alone.', why: 'Correct. The client can retry later and the login survives the outage.' },
            { text: '401 and clear the cookie so the client starts fresh.', why: 'That is the bug: the credentials are fine, the server is not.' },
            { text: '200 with an access token, without checking the session.', why: 'That fails open on revocation and would hand out tokens for possibly revoked sessions.' },
            { text: '404 because the session cannot be found.', why: 'The session was never looked up successfully; 404 would be misleading.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'iax-debug-redis-blip-4',
          kind: 'open',
          bridge: 'Let me test that: What else breaks when Redis is down?',
          interviewer: 'Beyond that endpoint, what does a Redis outage do to your whole API?',
          modelAnswer: `Everything. Redis is on the hot path of every request: the global rate limiter increments a counter in Redis and fails closed by default, and the authenticate middleware reads the session from Redis. So an outage is a full API outage, not a degraded one. The deep health check also pings Redis, so every task can be marked unhealthy at once and ECS may start replacing tasks that are not themselves broken.`,
          keyPoints: [
            'Limiter fails closed by default and sessions live in Redis: full outage',
            'Deep /health makes every task unhealthy at once and can cause task churn',
            'Mitigations: passOnStoreError on the global limiter, liveness/readiness split, replicated Redis',
            'Session reads cannot fail open without giving up revocation',
          ],
          extra: "If pushed: The mitigations are to set passOnStoreError so the global limiter fails open, split liveness from readiness so a dependency blip does not trigger task churn, and use a managed, replicated Redis. Sessions cannot fail open without losing revocation, so that part is a deliberate availability trade. express-rate-limit with rate-limit-redis fails closed by default: if the store errors the request errors. passOnStoreError: true fails open. ioredis also queues commands while disconnected and retries up to a limit, which turns an outage into latency before it becomes errors.",
          pushbacks: [
            { challenge: "If you fail open on rate limiting during an outage, an attacker can brute-force logins exactly then. Doesn't that defeat the purpose?", answer: "That is why I would fail open only on the global limiter and keep the login and reset limiters fail-closed. The global limiter protects capacity, and the authentication limiters protect accounts, so they deserve different failure modes. If Redis is down, logins fail anyway because sessions live there." },
          ],
          code: { lang: "typescript", caption: "backend/src/app.ts:162-182 (trimmed)", source: "app.get(\"/health\", async (req, res) => {\n  const [pgOk, redisOk] = await Promise.all([\n    db.execute(sql`SELECT 1`).then(() => true).catch(() => false),\n    redis.ping().then(() => true).catch(() => false),\n  ]);\n  const healthy = pgOk && redisOk;\n  res.status(healthy ? 200 : 503).json({\n    status: healthy ? \"OK\" : \"DEGRADED\",\n    postgres: pgOk ? \"connected\" : \"disconnected\",\n    redis: redisOk ? \"connected\" : \"disconnected\",\n  });\n});" },
        },
        {
          id: 'iax-debug-redis-blip-5',
          kind: 'open',
          bridge: 'Next: Your frontend also redirects to sign-in on any refresh failure. Is that right?',
          interviewer: 'Should the browser treat every failed refresh as a logout?',
          modelAnswer: `No, and that is a second half of the same bug. In my interceptor, any failure of the refresh call clears the auth state and sends the user to sign-in, including a network error or a 503. It should only treat a 401 or 403 from the refresh endpoint as logout. For a 5xx or a timeout it should keep the state, show a retry, and try again with backoff.\n\nThe lesson across both layers is the same: do not turn an infrastructure error into an authentication error. Map them separately and decide deliberately what degrades.`,
          keyPoints: [
            'Frontend interceptor clears auth on any refresh failure',
            'Only 401/403 on refresh should log out; 5xx and network errors should retry',
            'Same principle server and client: infrastructure errors are not auth errors',
          ],
          extra: "The interceptor in client/src/lib/axios-client.ts clears auth and redirects to sign-in on any failure of the refresh call. A better rule: 401 or 403 from refresh means signed out; network errors and 5xx keep the state and retry with backoff.",
        },
      ],
      takeaway: 'Do not turn infrastructure errors into auth errors, on the server or in the browser.',
    },
    {
      id: 'iax-rbac',
      title: 'RBAC: how it works, whether it is middleware, and what if someone forgets it',
      level: 'core',
      setup: 'Your resume says granular RBAC middleware enforcing workspace-level permissions. The real mechanism is a guard function called from controllers. A skeptical staff engineer will find that in five minutes, so say it first.',
      steps: [
        {
          id: 'iax-rbac-1',
          kind: 'open',
          interviewer: 'Explain how authorisation works in AstriX, end to end.',
          modelAnswer: `A user's role belongs to a membership, not to the user: a row in workspace members links a user, a workspace and a role. The routes carry the workspace id in the URL. In each controller I first call a function that looks up the caller's role in that workspace, which throws if they are not a member. Then I call roleGuard with the role and the permission the action needs, for example create task or delete project. roleGuard looks the role up in a static map from role to permission list and throws a 403 if the permission is missing.`,
          keyPoints: [
            'Role lives on workspace_members; resolved per workspace from the URL id',
            'getMemberRoleInWorkspace then roleGuard(role, [Permissions.X])',
            'Static map role to permissions in code: owner 14, admin 9, member 3',
            'Non-member gets 401, missing permission gets 403',
          ],
          extra: "If pushed: Three roles: owner has all fourteen permissions, admin nine, member three. Then the service runs queries scoped to the workspace id. Non-members get UnauthorizedException (401) from getMemberRoleInWorkspace, missing workspace gets 404, and a missing permission gets ForbiddenException (403). Role names are stored in the roles table and joined through workspace_members.role_id.",
          code: { lang: "typescript", caption: "backend/src/utils/roleGuard.ts and backend/src/controllers/task.controller.ts:33-34 (trimmed)", source: "export const roleGuard = (role: keyof typeof RolePermissions, requiredPermissions: PermissionType[]) => {\n  const permissions = RolePermissions[role];\n  const hasPermission = requiredPermissions.every((p) => permissions.includes(p));\n  if (!hasPermission) {\n    throw new ForbiddenException(\"You do not have the necessary permissions to perform this action\");\n  }\n};\n\n// in a controller\nconst { role } = await getMemberRoleInWorkspace(userId, workspaceId);\nroleGuard(role, [Permissions.CREATE_TASK]);" },
        },
        {
          id: 'iax-rbac-2',
          kind: 'open',
          bridge: 'Okay. Your resume says RBAC middleware. Is roleGuard middleware?',
          interviewer: 'Your resume says RBAC middleware. Is this middleware?',
          modelAnswer: `Strictly, no. The authenticate step is Express middleware. The permission check is a plain function that each controller calls after resolving the role. So the resume word is looser than the code.\n\nI would describe it as a permission guard enforced in the controller layer. That works, but it is a convention: every handler has to remember to call it. A more robust design is route-level middleware, something like requirePermission with the permission name, applied where the route is declared, so a missing one is visible in the route file.\n\nIf pushed: I would also like a test that enumerates all routes and fails if one has no declared permission.`,
          keyPoints: [
            'authenticate is middleware; roleGuard is a function called in controllers',
            'Say permission guard in the controller layer, not middleware',
            'Better: route-level requirePermission plus a route-enumeration test',
            'Resume action: change RBAC middleware to RBAC permission guards, or keep it only if you can defend the phrase',
          ],
          extra: "Express middleware has the signature (req, res, next). roleGuard has none of that: it is a pure function that throws. A middleware version would look like requirePermission(Permissions.CREATE_TASK) returning (req, res, next), applied in the route file, which also makes route-level enumeration testable.",
          pushbacks: [
            { challenge: "So the resume claims middleware and the code has none. Is that misleading?", answer: "It is looser than the code, yes. The authentication step is real middleware and the permission check is a guard function the controllers call. I should describe it as permission guards enforced in the controller layer, and I would change the resume to say that." },
          ],
        },
        {
          id: 'iax-rbac-3',
          kind: 'open',
          bridge: 'Pushing on that: So what happens when a developer forgets to call roleGuard?',
          interviewer: 'A new controller forgets roleGuard. What is the blast radius?',
          modelAnswer: `The role lookup still runs if they remembered that, so a non-member is still rejected. But any member, including a plain member with three permissions, could then call that action. For something like delete project that is privilege escalation inside a workspace, not across tenants.\n\nIt is exactly the weakness of a per-controller convention. I would close it by moving the permission to the route declaration and adding a test that walks the router and asserts each route declares one, or has an explicit public marker. I would also add negative tests: for each mutating route, a member-role caller gets 403.`,
          keyPoints: [
            'Forgotten guard: any workspace member gets the action; tenancy scoping still holds',
            'Fix: declare permission at the route, enumerate routes in a test',
            'Add negative tests: a lower role gets 403 on every mutating route',
          ],
          extra: "A route-enumeration test can walk app._router.stack in Express 4 or the router layers to list every route and assert each has a permission marker; a negative test asserts a MEMBER token gets 403 on every mutating route.",
          pushbacks: [
            { challenge: "Convention-based security fails eventually. Why did you not do it properly the first time?", answer: "Because I followed the pattern the original code used and it worked for the routes I had. I now think it should be structural. The honest position is that I know it is the weakest part of the authorisation design and what the fix looks like, but I have not made it yet." },
          ],
        },
        {
          id: 'iax-rbac-4',
          kind: 'code-bug',
          bridge: 'Say more: Here is a controller from a pull request. Spot the problem.',
          interviewer: 'This project-deletion handler has an authorisation bug. Which line?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/controllers/project.controller.ts, with one line broken.',
            source: `export const deleteProjectController = asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const projectId = projectIdSchema.parse(req.params.id);
  const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);

  const { role } = await getMemberRoleInWorkspace(userId, workspaceId);
  roleGuard(role, [Permissions.VIEW_ONLY]);

  await deleteProjectService(workspaceId, projectId);
  return res.status(200).json({ message: "Project deleted successfully" });
});`,
          },
          bugLines: [7],
          explanation: 'The guard asks for VIEW_ONLY, which every role holds, so any member can delete a project. The real controller requires DELETE_PROJECT. It is a copy-paste mistake the compiler cannot see, which is why you want a negative test per mutating route.',
          fixedSource: `  roleGuard(role, [Permissions.DELETE_PROJECT]);`,
        },
        {
          id: 'iax-rbac-5',
          kind: 'open',
          bridge: 'I see a permissions column on the roles table. If I edit it in the database, does your authorisation change?',
          interviewer: 'The roles table has a permissions column. If an admin edits it, what changes?',
          modelAnswer: `Nothing changes in behaviour, and that is a trap in my own design. The roles table stores a permissions array, but the enforcement reads a static map in code, so editing the column has no effect. I would be careful to say the code is the source of truth.\n\nThat is a smell: two sources for the same fact. Either I make the database authoritative, load role permissions at startup or per request with a short cache, and let it be editable, or I remove the column. For three fixed roles, I would keep the code map and drop the column, because it is simpler and reviewable in a pull request.`,
          keyPoints: [
            'The roles.permissions column is not read by enforcement',
            'Code map is authoritative; two sources of truth is a smell',
            'Either load from the database with a cache, or delete the column',
            'Also: ADD_MEMBER is defined but not enforced anywhere, and the invite code is readable by any member through GET workspace',
          ],
          extra: "The roles table has a permissions array column and a seed script, but RolePermissions in code is what roleGuard reads. A test named for the column would pass without proving enforcement. The invite code exposure: GET /workspace/:id returns inviteCode to any member.",
          pushbacks: [
            { challenge: "Dead configuration in the database is how privilege bugs hide. How do you know nothing else reads that column?", answer: "By searching the code for reads of it, which I did, and by the fact that behaviour does not change when I edit it. A test that changes the column and asserts a permission outcome would settle it. If I keep the column I would load permissions from it; otherwise I remove it." },
          ],
        },
      ],
      takeaway: 'Say permission guard in the controller layer, not middleware. The honest weaknesses are the convention-based enforcement, ADD_MEMBER unenforced, and the unused permissions column.',
    },
    {
      id: 'iax-tenancy',
      title: 'Tenant isolation: can user A read workspace B\'s tasks?',
      level: 'deep',
      setup: 'A security engineer assumes a multi-tenant bug and tries to find it: guessing ids, mixing workspace and project ids, deleting across tenants. Your service layer is the answer.',
      steps: [
        {
          id: 'iax-tenancy-1',
          kind: 'open',
          interviewer: 'A user in workspace A somehow learns the id of a task in workspace B. What stops them reading or deleting it?',
          modelAnswer: `Not the id being secret. UUIDs are unguessable, but I treat that as a bonus, not the control. The control is that every route carries a workspace id, the caller's membership and role are resolved for that workspace, and the service queries are scoped to it. If the user is not a member of the workspace in the URL, they stop at the role lookup with a 401. If they pass their own workspace id with the foreign task id, the task query filters on workspace id and project id as well, so it returns not found. Delete includes the workspace id in its where clause.\n\nSo they cannot cross the boundary by swapping ids.`,
          keyPoints: [
            'Control: membership in the URL workspace, then queries scoped by workspace id',
            'Unguessable UUIDs are defence in depth, not the control',
            'Foreign task id plus own workspace id returns 404 because of the scoped where clause',
          ],
          extra: "Tenant scoping has three layers: membership in the workspace in the URL, project must belong to that workspace, task must belong to that project; read and delete queries also filter on workspace_id. UUID v4 ids are not a security control.",
          pushbacks: [
            { challenge: "Relying on 404 for cross-tenant ids means one forgotten where clause leaks everything. What is your safety net?", answer: "Today the net is review and integration tests, and that is thinner than I would like. The structural fix is helpers that require the workspace id, plus a cross-tenant test matrix, and for hard isolation Postgres row-level security. I would not claim the current design makes a missed filter impossible." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/task.service.ts:237-248 (trimmed)", source: "export const deleteTaskService = async (workspaceId: string, taskId: string) => {\n  const [deleted] = await db\n    .delete(tasks)\n    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))\n    .returning();\n\n  if (!deleted) {\n    throw new NotFoundException(\"Task not found or does not belong to the specified workspace\");\n  }\n};" },
        },
        {
          id: 'iax-tenancy-2',
          kind: 'open',
          bridge: 'Different angle: Walk the update-task path precisely. Where are the checks?',
          interviewer: 'Walk me through exactly which checks an update-task request passes.',
          modelAnswer: `The route is update with workspace id, project id and task id. First authenticate. Then the controller resolves the caller's role in that workspace and checks the edit permission. Then the service loads the project and checks it belongs to the workspace, loads the task and checks it belongs to that project, and if there is an assignee it checks the assignee is a member of the workspace. Only then does it run the update.`,
          keyPoints: [
            'authenticate, role lookup, EDIT_TASK guard, project in workspace, task in project, assignee in workspace',
            'Final UPDATE is keyed on the task id only; checks are check-then-act in the same request',
            'Improvement: scope the UPDATE with the workspace id too',
          ],
          extra: "If pushed: One honest detail: the final update's where clause is just the task id. It is safe because the earlier checks ran in the same request, but scoping the update by workspace as well would be defence in depth, and I would add it. updateTaskService runs project lookup, task lookup, assignee membership check and then UPDATE ... WHERE id = taskId. Those are separate statements, not one transaction, so a membership change between check and update is theoretically possible; the practical risk is small but real.",
          pushbacks: [
            { challenge: "Four separate queries for one update, with no transaction. That sounds like a race waiting to happen.", answer: "There is a window, yes. The checks and the update are not atomic. The consequence is small here because the worst case is an update landing just after a membership change. If it mattered more I would fold the scoping into the UPDATE's WHERE clause or wrap the sequence in a transaction with a row lock." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/task.service.ts:94-110 (trimmed)", source: "const [project] = await db.select().from(projects).where(eq(projects.id, projectId));\nif (!project || project.workspaceId !== workspaceId) {\n  throw new NotFoundException(\"Project not found or does not belong to this workspace\");\n}\n\nconst [task] = await db.select().from(tasks).where(eq(tasks.id, taskId));\nif (!task || task.projectId !== projectId) {\n  throw new NotFoundException(\"Task not found or does not belong to this project\");\n}" },
        },
        {
          id: 'iax-tenancy-3',
          kind: 'code-bug',
          bridge: 'Now be specific: Here is a new endpoint a teammate wrote. Is it tenant-safe?',
          interviewer: 'Which line makes this delete endpoint leak across tenants?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on deleteTaskService in backend/src/services/task.service.ts, with the scope removed.',
            source: `export const deleteTaskService = async (workspaceId: string, taskId: string) => {
  const [deleted] = await db
    .delete(tasks)
    .where(eq(tasks.id, taskId))
    .returning();

  if (!deleted) {
    throw new NotFoundException("Task not found");
  }
};`,
          },
          bugLines: [4],
          explanation: 'The where clause matches on the task id alone, so any member of any workspace with delete rights in their own workspace could delete a task in another by passing a foreign task id. The real service uses and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)).',
          fixedSource: `    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))`,
        },
        {
          id: 'iax-tenancy-4',
          kind: 'open',
          bridge: 'Let me test that: How do you know you have not missed one anywhere?',
          interviewer: 'How would you find or prevent a missed tenant scope across forty routes?',
          modelAnswer: `By making it testable rather than relying on review. A cross-tenant test per resource: create two workspaces with a user in each, then for every read, update and delete route call it with workspace A's credentials and workspace B's ids and assert 404 or 403 and that B's data is unchanged. I have integration tests that run against a real Postgres, which is the right place for it.`,
          keyPoints: [
            'Cross-tenant test matrix against real Postgres: A credentials, B ids',
            'Helpers that require the workspace id as an argument',
            'Row-level security: strongest, but set the tenant per transaction with a pool',
            '[confirm: which existing tests already cover cross-workspace access, before you claim it]',
          ],
          extra: "If pushed: Structurally, I could force scoping: a repository helper that takes the workspace id as a required argument, or Postgres row-level security keyed on a session setting, where the database itself refuses cross-tenant rows. RLS is stronger but adds operational complexity with a connection pool, since you must set the tenant per transaction. Row-level security in Postgres: CREATE POLICY ... USING (workspace_id = current_setting('app.workspace_id')::uuid). With a pooled connection you must set the setting per transaction with SET LOCAL, otherwise one request's tenant leaks into the next.",
          pushbacks: [
            { challenge: "Tests only show the cases you thought of. How do you know the matrix is complete?", answer: "I do not, which is why I would generate it from the route list rather than write it by hand: one test per route and per foreign id type. Completeness is still bounded by what the generator knows, so I would pair it with a structural control such as required workspace arguments." },
          ],
        },
        {
          id: 'iax-tenancy-5',
          kind: 'open',
          bridge: 'Next: What status code do you return to a non-member, and does it matter?',
          interviewer: 'You return 401 to a user who is not a member of a workspace. Is that right?',
          modelAnswer: `Not quite. A 401 means unauthenticated, and the user is authenticated, just not allowed here, which is a 403, or a 404 if I want to hide that the workspace exists. It also has a practical cost: my axios interceptor treats a 401 as an expired access token, so it tries a refresh and a retry before giving up, which turns one forbidden request into three.\n\nI would change the non-member case to 404, since it also avoids confirming that the workspace id exists, and keep 403 for a member who lacks the permission.`,
          keyPoints: [
            '401 means unauthenticated; non-member should be 403 or 404',
            'Interceptor treats 401 as expiry, so a forbidden request costs extra refresh and retry calls',
            '404 for non-members avoids confirming the workspace exists',
          ],
          extra: "Status code semantics: 401 means no valid credentials, 403 means authenticated but not allowed, 404 can deliberately hide existence. The frontend interceptor retries on 401 after a refresh, so a wrong status code costs two extra requests.",
          pushbacks: [
            { challenge: "Switching to 404 hides errors from legitimate users who just lack access. Isn't that worse UX?", answer: "It can be, so I would use 404 only where revealing existence matters, such as a workspace id the caller does not belong to, and 403 where the user is a member who lacks a permission, since a clear message helps them there." },
          ],
        },
      ],
      takeaway: 'Tenant isolation is membership plus workspace-scoped queries, not secret ids. Test it with a cross-tenant matrix and say the 401 for non-members is a wart.',
    },
    {
      id: 'iax-schema',
      title: 'Schema, foreign keys and indexes',
      level: 'core',
      setup: 'An interviewer asks you to draw the database from memory, then asks about delete rules and indexes. The tables are seven; the details are where people bluff.',
      steps: [
        {
          id: 'iax-schema-1',
          kind: 'open',
          interviewer: 'Draw me your database schema and explain the relationships.',
          modelAnswer: `Seven tables. Users, with the email, password hash and a current workspace pointer. Accounts, linking a user to a sign-in identity such as email or Google, unique on provider and provider id. Workspaces, with an owner and an invite code. Roles, the three role names. Workspace members, the join between user, workspace and role, unique on user and workspace. Projects belong to a workspace. Tasks belong to a project and a workspace, and have an optional assignee, a status, a priority, a due date and a unique task code.\n\nSo the domain is user to workspace to project to task, and a user belongs to many workspaces through a membership row that carries the role.`,
          keyPoints: [
            'Tables: users, accounts, workspaces, roles, workspace_members, projects, tasks',
            'Role is on the membership, unique (user_id, workspace_id)',
            'Tasks carry both project_id and workspace_id (deliberate denormalisation for scoping)',
            'Enums for role name, permission, task status, priority, provider',
          ],
          extra: "Tasks carry both project_id and workspace_id even though the project implies the workspace. That denormalisation makes scoping queries and indexes simpler, at the cost of keeping the two consistent, which the service checks on every write.",
        },
        {
          id: 'iax-schema-2',
          kind: 'oneword',
          bridge: 'Okay. Delete rules.',
          interviewer: 'Which ON DELETE action makes the database remove a workspace\'s projects and tasks automatically when the workspace is deleted?',
          accepted: ['cascade', 'on delete cascade'],
          explanation: 'ON DELETE CASCADE. Projects and tasks cascade from their workspace, memberships cascade from user and workspace, and a task\'s assignee is SET NULL when the user is deleted. Some references, such as the workspace owner and the task creator, have no cascade, which is what makes deleting an account fail with a foreign key error.',
        },
        {
          id: 'iax-schema-3',
          kind: 'open',
          bridge: 'Pushing on that: You said deleting an account is awkward. Explain.',
          interviewer: 'What happens when a user deletes their account?',
          modelAnswer: `It can fail. Memberships cascade and a task's assignee is set to null, but the workspace owner column and the task created-by column reference users without a cascade rule. So deleting a user who owns a workspace or who created tasks violates a foreign key and the request returns a 500. That is a bug in my delete-account path, not a design choice.\n\nThe fix is a decision, not a one-liner: transfer or delete the owned workspaces first, and decide what created-by should become, either set null with a nullable column or reassign to the workspace owner, and then catch the foreign key violation and return a clear error instead of a 500.`,
          keyPoints: [
            'owner_id and created_by reference users without ON DELETE; deleting such a user violates the foreign key',
            'Result is a 500; a real bug in the delete-account path',
            'Fix needs a product decision: transfer ownership, nullable created_by, or soft delete',
          ],
          extra: "Foreign keys without ON DELETE default to NO ACTION, so the delete fails with a violation (SQLSTATE 23503). Options: SET NULL with a nullable column, RESTRICT with a clear message, transfer ownership, or soft delete with an is_active flag; the users table already has isActive.",
          pushbacks: [
            { challenge: "You describe a 500 on account deletion as a bug, but is deletion even a requirement you thought through?", answer: "I built the endpoint before I decided the rules, which is the honest cause of the bug. The right order is to decide what happens to owned workspaces and authored tasks, then encode that in the schema and the service. I would pick transfer or block-with-message first, because silently deleting a team's workspace is dangerous." },
          ],
          code: { lang: "typescript", caption: "backend/src/db/schema.ts:92-94, 205-207 (trimmed; the comment is a note, not repo code)", source: "ownerId: uuid(\"owner_id\")\n  .notNull()\n  .references((): AnyPgColumn => users.id),   // no onDelete: deleting an owner fails\n\nassignedTo: uuid(\"assigned_to\").references(() => users.id, {\n  onDelete: \"set null\",\n})," },
        },
        {
          id: 'iax-schema-4',
          kind: 'open',
          bridge: 'Say more: The tasks table has many indexes. Too many?',
          interviewer: 'Tasks has seven secondary indexes plus the primary key. Is that too many?',
          modelAnswer: `Possibly, and I would justify each rather than defend the count. The indexes serve the list query: workspace plus created-at for newest first, workspace plus status, workspace plus project, and singles on assignee, project and creator, plus the unique task code. Every extra index slows inserts and updates and takes space, and at the table sizes I have, none of this is measured.`,
          keyPoints: [
            'Each index tied to a query: list, filters, cascades',
            'Cost: slower writes, storage; nothing here is measured on real data',
            'Verify with EXPLAIN ANALYZE and index usage statistics, then drop unused',
            'Leading-column composites can make single-column indexes redundant',
          ],
          extra: "If pushed: What I would do is check actual query plans with EXPLAIN ANALYZE on realistic data and the pg stat views for index usage, then drop the ones nothing uses. Foreign key columns are worth indexing because deletes and cascades scan them, but a composite that starts with workspace id may make some single-column ones redundant. Useful diagnostics: EXPLAIN (ANALYZE, BUFFERS) on the real list query, and pg_stat_user_indexes.idx_scan to find indexes that are never used. A unique index (tasks_task_code_idx) also enforces a constraint, so it is not optional.",
          pushbacks: [
            { challenge: "Seven indexes on one table looks like you added them without looking at queries.", answer: "I tied each to a query path when I designed them, but I have not validated them against real data, and I said so. The right response is to measure: look at the plans for the list and filter queries and the usage counters, and drop what is unused. I would not defend the count without that." },
          ],
        },
        {
          id: 'iax-schema-5',
          kind: 'open',
          bridge: 'What breaks first with a hundred million tasks?',
          interviewer: 'If one workspace had a hundred million tasks, what breaks first in the task list?',
          modelAnswer: `The list uses offset pagination, so page ten thousand makes Postgres walk and discard a million rows. That is the first thing to degrade. The keyword search uses ILIKE with a leading wildcard, which cannot use a normal B-tree index, so it scans, and I do not escape percent and underscore in the keyword.\n\nThe fixes are keyset pagination on created-at and id, a trigram or full-text index for search, escaping wildcards, and capping page size, which is already one to one hundred. After that it is connection and replica questions, not query shape.\n\nI have not benchmarked any of it. That is the order I would expect, not a measurement.`,
          keyPoints: [
            'OFFSET walks and discards rows; keyset pagination fixes it',
            'ILIKE with leading % cannot use a B-tree; trigram or full-text index',
            'Escape % and _ in user keywords',
            'Say it is expected order, not measured',
          ],
          extra: "Keyset pagination: WHERE (created_at, id) < (:lastCreatedAt, :lastId) ORDER BY created_at DESC, id DESC LIMIT n. It needs an index on those columns and does not support jumping to page N. pg_trgm with a GIN index supports ILIKE '%term%' lookups.",
          pushbacks: [
            { challenge: "Offset pagination works fine up to a few thousand rows. Is this premature optimisation?", answer: "For today's data yes, and I would not rewrite it without evidence. The question was what breaks first at a hundred million tasks, and offset is the honest answer. I would change it when page depth or latency showed up in the metrics." },
          ],
        },
      ],
      takeaway: 'Seven tables, role on the membership, cascades where children die with the parent, and the owner and created-by gap that makes account deletion fail.',
    },
    {
      id: 'iax-debug-unique',
      title: 'Debug: duplicate task codes and double-linked Google logins',
      level: 'deep',
      setup: 'After the Mongo to Postgres port, two tasks have the same code and one person has two Google account rows. Nothing throws. You must find why the database allowed it and ship a safe repair.',
      steps: [
        {
          id: 'iax-debug-unique-1',
          kind: 'open',
          interviewer: 'Two tasks share a task code and one person has two Google identity rows, with no errors in the logs. How do you debug it?',
          modelAnswer: `I start from the invariant, not the symptom. Task codes, invite codes and a provider plus provider id pair are supposed to be unique, so the first question is whether the database enforces that. I diff the schema file and the generated migrations for unique indexes, and I query the live table for duplicates with group by and having count over one.\n\nThat is what I found: the AI-assisted port omitted unique on invite code, task code and the provider pair, and I missed it in review. Task codes were three hex characters then, only 4096 values, so duplicates were certain.`,
          keyPoints: [
            'Debug from the invariant: does the database enforce it?',
            'Query for duplicates with GROUP BY HAVING count > 1',
            'Root cause: three UNIQUE constraints omitted in the AI-assisted port and missed in my review',
            '3 hex chars = 4096 values, so collisions were certain',
          ],
          extra: "If pushed: The root cause is a port that I reviewed by columns without diffing constraints. The fix has three parts: widen the codes, repair existing data, then add the unique indexes. Detection queries: SELECT task_code, count(*) FROM tasks GROUP BY task_code HAVING count(*) > 1; and the same on accounts (provider, provider_id). Three hex characters give 16^3 = 4096 values, so by the birthday bound collisions appear after only about 75 tasks.",
          pushbacks: [
            { challenge: "If duplicates were certain, why did nothing fail in your tests?", answer: "Because the tests exercised single-task paths on a constraint the schema no longer declared, and nothing asserted uniqueness. That is the lesson: constraint behaviour needs its own tests, and a duplicate-insert test against real Postgres would have failed immediately." },
          ],
        },
        {
          id: 'iax-debug-unique-2',
          kind: 'code-bug',
          bridge: 'Different angle: Now the repair. A colleague wrote this migration. Will it deploy?',
          interviewer: 'Which line makes this migration fail mid-deploy on production data?',
          code: {
            lang: 'sql',
            caption: 'A broken ordering of backend/src/db/migrations/0003_restore_unique_constraints.sql',
            source: `CREATE UNIQUE INDEX "tasks_task_code_idx" ON "tasks" USING btree ("task_code");
UPDATE "tasks" SET "task_code" = 'task-' || substr(md5("id"::text), 1, 12)
WHERE "task_code" IN (SELECT "task_code" FROM "tasks" GROUP BY "task_code" HAVING count(*) > 1);`,
          },
          bugLines: [1],
          explanation: 'Creating the unique index first fails as soon as duplicate rows exist, which is exactly the data the migration is meant to repair. The real file repairs duplicates first, rewriting only duplicated codes with a deterministic value derived from md5 of the row id so references keep working, then creates the index.',
          fixedSource: `UPDATE "tasks" SET "task_code" = 'task-' || substr(md5("id"::text), 1, 12)
WHERE "task_code" IN (SELECT "task_code" FROM "tasks" GROUP BY "task_code" HAVING count(*) > 1);
CREATE UNIQUE INDEX "tasks_task_code_idx" ON "tasks" USING btree ("task_code");`,
        },
        {
          id: 'iax-debug-unique-3',
          kind: 'open',
          bridge: 'Now be specific: Why does the repair rewrite codes instead of deleting duplicate tasks?',
          interviewer: 'Why rewrite the duplicated codes rather than delete the duplicate rows?',
          modelAnswer: `Because the rows are real user data. Two tasks with the same code are two different tasks, so deleting one would lose work. The code is only a label, so I give the duplicates a deterministic new value derived from the row id. Only the duplicated ones are rewritten, so everything that referenced a unique code keeps working.\n\nFor the double-linked Google identities the situation is different: those are redundant link rows to the same person, so the migration keeps the oldest link per identity and removes the rest. In both cases I want the repair to be deterministic and safe to re-run.`,
          keyPoints: [
            'Task rows are real data; the code is a label, so rewrite it deterministically',
            'Account link duplicates are redundant, so keep the oldest',
            'Repair is deterministic and re-runnable',
          ],
          extra: "The prelude also lowercases mixed-case emails unless that would collide with another account, leaving collisions for a human. Deterministic replacement uses md5 of the row id, which is stable if the migration reruns.",
          pushbacks: [
            { challenge: "Rewriting rows in a migration is risky. What if the replacement collides?", answer: "A collision is astronomically unlikely for md5 of a unique id, and the unique index would then fail the migration, which stops the deploy before new code runs. That is the right failure mode. I would also run the migration against a copy of production data first." },
          ],
          code: { lang: "sql", caption: "backend/src/db/migrations/0003_restore_unique_constraints.sql:7-17 (trimmed)", source: "UPDATE \"workspaces\" SET \"invite_code\" = md5(\"id\"::text)\nWHERE \"invite_code\" IN (SELECT \"invite_code\" FROM \"workspaces\" GROUP BY \"invite_code\" HAVING count(*) > 1);\nUPDATE \"users\" u SET \"email\" = lower(u.\"email\")\nWHERE u.\"email\" <> lower(u.\"email\")\n  AND NOT EXISTS (SELECT 1 FROM \"users\" o WHERE o.\"id\" <> u.\"id\" AND lower(o.\"email\") = lower(u.\"email\"));" },
        },
        {
          id: 'iax-debug-unique-4',
          kind: 'oneword',
          bridge: 'Name the pattern.',
          interviewer: 'Repair the data first and tighten the schema second: which migration style is this? (two words, with a slash or a hyphen)',
          accepted: ['expand contract', 'expand/contract', 'expand-contract', 'expand then enforce', 'expand/enforce'],
          explanation: 'Called expand then enforce here, a cousin of expand/contract: make the change safe for old code, repair the data, then enforce the constraint. The deploy runs migrations as a one-off task while old tasks still serve, so each migration must be safe with the previous code running.',
        },
        {
          id: 'iax-debug-unique-5',
          kind: 'open',
          bridge: 'Let me test that: How do you make sure a schema port cannot lose constraints silently again?',
          interviewer: 'What changed in your process so it cannot happen silently again?',
          modelAnswer: `Two things. A CI step in the pull request workflow that runs drizzle-kit check, then generates a migration named drift-check and fails if that changes anything in the migrations folder, so a schema change without a migration fails the build.\n\nAnd I changed what I review in a port: a diff of constraints and indexes, not just columns. I also raised the entropy: invite codes are 128 random bits and task codes are task plus twelve hex characters, 48 bits, both unique-indexed, so a collision now errors instead of silently duplicating.`,
          keyPoints: [
            'CI: drizzle-kit check plus a generate that must not change files',
            'Review constraint diffs, not just columns',
            '128-bit invite codes, 48-bit task codes, unique-indexed',
            'Found partly by luck; real-Postgres integration tests now',
          ],
          extra: "If pushed: The discovery itself was partly luck, the seed script needed a real constraint to target. I would rather find these by test, so the integration tests run against a real Postgres. pr-check.yml step: run drizzle-kit check, then drizzle-kit generate --name drift-check and fail if git shows changes under src/db/migrations.",
          pushbacks: [
            { challenge: "A drift check only catches schema versus migration drift, not a constraint you never declared. So it would not have caught your bug.", answer: "Correct, and I should be precise: it would not have caught a constraint I never wrote in the first place. It prevents the second class of error. For the first I rely on reviewing constraint diffs against the old model and on real-Postgres tests that insert duplicates and expect failure." },
          ],
        },
      ],
      takeaway: 'A port needs a diff of constraints, repair has to run before the index, and CI should fail on schema drift.',
    },
    {
      id: 'iax-transactions',
      title: 'Transactions, races and the connection pool',
      level: 'deep',
      setup: 'You said registration runs in a transaction. A backend engineer asks why, what isolation level, what races remain, and whether your bcrypt call sits inside it.',
      steps: [
        {
          id: 'iax-transactions-1',
          kind: 'open',
          interviewer: 'Why is registration a transaction, and what is in it?',
          modelAnswer: `Registration writes five things that must all happen or none: the user, the email account row, a default workspace, the owner membership, and the user's current workspace pointer. If it stopped halfway, I would have a user with no workspace, which breaks the app in a confusing way. In Postgres that is one transaction with Drizzle's transaction callback, passing the transaction handle into every statement.\n\nThat is one reason I chose a monolith on one database: I get ACID across those tables, where microservices would need a saga.\n\nThe email verification step runs after the commit, best effort, so an email failure cannot undo registration.`,
          keyPoints: [
            'Five writes, all or nothing: user, account, workspace, owner membership, current workspace',
            'Transaction handle passed to every statement',
            'Email verification is after commit and best effort',
            'Monolith choice buys ACID instead of a saga',
          ],
          extra: "Drizzle's db.transaction commits when the callback resolves and rolls back when it throws. The tx handle must be used for every statement inside; using the global db would run outside the transaction on another connection.",
          code: { lang: "typescript", caption: "backend/src/services/auth.service.ts:98-128 (trimmed)", source: "const { userId, workspaceId } = await db.transaction(async (tx) => {\n  const [existingUser] = await tx.select().from(users).where(eq(users.email, email));\n  if (existingUser) throw new BadRequestException(\"Email already exists\");\n\n  const passwordHash = await hashValue(password);\n  const [user] = await tx.insert(users).values({ email, name, passwordHash }).returning();\n  await tx.insert(accounts).values({ userId: user.id, provider: \"EMAIL\", providerId: email });\n  // ... workspace, membership and current-workspace writes\n  return { userId: user.id, workspaceId: workspace.id };\n});" },
        },
        {
          id: 'iax-transactions-2',
          kind: 'open',
          bridge: 'Next: What isolation level, and does it protect against two people registering the same email?',
          interviewer: 'What isolation level is that, and does it stop two simultaneous registrations with the same email?',
          modelAnswer: `It is Postgres's default, read committed. And no, the transaction alone does not stop it. The code does a select for an existing email and then an insert, so two concurrent requests can both see no row and both try to insert. What actually stops the duplicate is the unique index on email, so the second insert fails.\n\nThe weakness is that I do not catch that error: the second request gets a database unique-violation, code 23505, surfaced as a 500 instead of a clean 400 saying the email exists. The fix is to catch 23505 and map it, and in the join-by-invite path I already do exactly that.`,
          keyPoints: [
            'Default read committed; check-then-insert races',
            'The unique index on email is the real guard',
            'Register does not catch 23505, so the loser gets a 500',
            'Join-by-invite already maps 23505 to a 400',
          ],
          extra: "Postgres READ COMMITTED sees only committed data per statement, so two concurrent check-then-insert transactions both pass the check. SERIALIZABLE would abort one with a serialization failure, but the unique index is simpler and cheaper. SQLSTATE 23505 is unique_violation.",
          pushbacks: [
            { challenge: "So the transaction does not protect you at all. Why do you call it a transaction benefit?", answer: "It protects atomicity: all five writes happen or none do. It does not provide uniqueness; the unique index does. They solve different problems, and the bug is that I did not map the index's error to a clean response." },
          ],
        },
        {
          id: 'iax-transactions-3',
          kind: 'code-bug',
          bridge: 'Okay. Here is the transaction shape. There is a performance bug under load. Where?',
          interviewer: 'Under a burst of registrations the API hangs and the pool is exhausted. Which line?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on registerUserService in backend/src/services/auth.service.ts.',
            source: `await db.transaction(async (tx) => {
  const [existing] = await tx.select().from(users).where(eq(users.email, email));
  if (existing) throw new BadRequestException("Email already exists");

  const passwordHash = await hashValue(password);
  const [user] = await tx.insert(users).values({ email, name, passwordHash }).returning();
  // ... account, workspace, membership writes
});`,
          },
          bugLines: [5],
          explanation: 'The bcrypt hash, tens to hundreds of milliseconds of CPU, runs while holding a pooled connection and an open transaction. With a pool of 15 per task, a burst of registrations pins every connection on hashing and other requests wait. Hash the password before opening the transaction.',
          fixedSource: `const passwordHash = await hashValue(password);
await db.transaction(async (tx) => {
  const [existing] = await tx.select().from(users).where(eq(users.email, email));
  if (existing) throw new BadRequestException("Email already exists");
  const [user] = await tx.insert(users).values({ email, name, passwordHash }).returning();
});`,
        },
        {
          id: 'iax-transactions-4',
          kind: 'open',
          bridge: 'Pushing on that: Now do the arithmetic on the pool at scale.',
          interviewer: 'Each task has a pool of fifteen. What does that mean for the database as you scale out?',
          modelAnswer: `Each task can open up to fifteen connections and autoscaling goes to four tasks, so the database may see up to sixty connections from the API alone, plus the one-off migration task. Postgres has a connection limit, and a managed plan may have a low one. So the ceiling is the database, not my code.\n\nThe levers are a smaller pool per task, a pooler such as PgBouncer in transaction mode, or a managed database's built-in pooler, and fewer long transactions, like the hashing inside the transaction. I export pool gauges in the metrics, such as waiting count, so I can see saturation instead of guessing.`,
          keyPoints: [
            '15 per task times 4 tasks = 60 connections, plus migration task',
            'The database connection limit is the real ceiling',
            'Levers: smaller pool, a pooler, shorter transactions',
            'Pool gauges are exported; read the waiting count before changing anything',
          ],
          extra: "Rule of thumb: connections used = concurrent in-flight queries, not users. Little's law: average concurrent queries = arrival rate times average query time, so slow transactions inflate the number. PgBouncer in transaction mode shares server connections between clients but breaks session-level features such as advisory locks and prepared statements unless configured.",
          pushbacks: [
            { challenge: "Sixty connections is trivial for Postgres. You are inventing a problem.", answer: "On a large instance yes. Many managed or free-tier plans cap connections at a few dozen, and I do not know the limit of the plan this deployment uses, so I would check that number before claiming a problem. The arithmetic is how I would decide whether to care." },
          ],
        },
        {
          id: 'iax-transactions-5',
          kind: 'open',
          bridge: 'Say more: Show me you understand the join-by-invite race.',
          interviewer: 'Two users click the same invite link at once, or the same user double-clicks. What happens?',
          modelAnswer: `The join checks for an existing membership, then inserts. The check alone is racy, so the real guard is the unique index on user and workspace. If two inserts race, one wins and the other fails with unique-violation 23505, which the code catches and turns into a 400 saying you are already a member.\n\nThe invite is a bearer capability: anyone with the link can join as a member. The protections are a 128-bit code, an authenticated user, the lowest role, and the ability for an owner or admin to rotate the code. Weaknesses: codes never expire, and any workspace member can read the code through the workspace endpoint.`,
          keyPoints: [
            'Check-then-insert is racy; the unique (user_id, workspace_id) index is the guard',
            '23505 caught and mapped to a 400',
            'Bearer capability: 128 bits, auth required, MEMBER role, rotatable',
            'Weaknesses: no expiry; invite code readable by any member',
          ],
          extra: "The join flow reads the workspace by invite code, checks existing membership, selects the MEMBER role and inserts the membership. The guard is the unique index on (user_id, workspace_id) in workspace_members.",
          pushbacks: [
            { challenge: "A leaked invite link lets anyone into the workspace. Calling it a capability does not make it safe.", answer: "A bearer link is only as safe as its holders, and codes here do not expire. The mitigations are 128 bits of entropy, authentication, the lowest role and rotation, and I would add expiry, use counts and approval for sensitive workspaces. I listed it as a weakness for that reason." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/member.service.ts:51-60", source: "try {\n  await db.insert(workspaceMembers).values({ userId, workspaceId: workspace.id, roleId: role.id });\n} catch (error) {\n  const code = (error as { code?: string } | undefined)?.code;\n  if (code === \"23505\") {\n    // unique_violation - lost the race against a concurrent join.\n    throw new BadRequestException(\"You are already a member of this workspace\");\n  }\n  throw error;\n}" },
        },
      ],
      takeaway: 'The transaction gives atomicity, not uniqueness: the unique index does that. Never hold a pooled connection across slow CPU work.',
    },
    {
      id: 'iax-aws-arch',
      title: 'The AWS architecture: Fargate, ALB, VPC, S3 and CloudFront',
      level: 'core',
      setup: 'The resume says you architected the AWS deployment. A cloud engineer asks you to draw it, justify each choice and find the single points of failure.',
      steps: [
        {
          id: 'iax-aws-arch-1',
          kind: 'open',
          interviewer: 'Walk me through the AWS architecture of AstriX, from the browser to the database.',
          modelAnswer: `The browser loads the React app from CloudFront, which serves a private S3 bucket through origin access control, so the bucket is not public. The app then calls the API directly at an Application Load Balancer over HTTPS. The load balancer sits in public subnets and forwards to ECS Fargate tasks in private subnets, each running one Express container.\n\nThe container talks to Postgres and Redis, which are external managed services, and reaches Google and the email provider through a NAT gateway. Secrets are SSM SecureStrings encrypted with a customer-managed KMS key, injected into the task definition. It is all Terraform modules composed in one environment, and GitHub Actions deploys through OIDC.`,
          keyPoints: [
            'CloudFront plus private S3 with OAC for the SPA',
            'ALB in public subnets, Fargate tasks in private subnets, one NAT gateway',
            'Postgres and Redis are external managed services reached through the NAT; do not say RDS',
            'Secrets: SSM SecureString with a customer-managed KMS key into the task definition',
          ],
          extra: "The SPA and API are on different origins on purpose: the API is not behind CloudFront so dynamic cookie-authenticated responses are never cached. The cost is cross-site cookies and CORS preflights; a CloudFront behaviour for /api with caching disabled and cookie forwarding is the alternative.",
        },
        {
          id: 'iax-aws-arch-2',
          kind: 'open',
          bridge: 'Why Fargate? Why not EC2, EKS or Lambda?',
          interviewer: 'Why Fargate rather than EC2, Kubernetes or Lambda?',
          modelAnswer: `For a single containerised API run by one person, Fargate removes the work I do not want: no instances to patch, no cluster to operate, and I pay per task. EKS adds a control plane and a lot of operational surface that a single service does not justify. Raw EC2 means I manage the hosts and the scaling.\n\nLambda is a fair alternative, but this is a long-lived Express app with a connection pool and a Redis connection, and I would have to rethink pooling and cold starts. It would also change how the whole app is structured.`,
          keyPoints: [
            'Fargate: no hosts to patch, per-task pricing, fits one container service',
            'EKS: operational overkill for one service; EC2: you manage hosts',
            'Lambda: possible, but connection pooling and cold starts change the design',
            'Cost per unit of compute is higher; revisit at steady load',
          ],
          extra: "If pushed: The trade-off I accept is cost: Fargate is more expensive per unit of compute than EC2, which I would revisit at steady, high load. Fargate task definition here: 512 CPU units (0.5 vCPU), 1024 MiB, awsvpc networking, rolling deployment with minimum healthy 100 percent and maximum 200 percent, circuit breaker with rollback.",
          pushbacks: [
            { challenge: "Fargate is expensive. For one service, a single EC2 instance would be a fraction of the cost.", answer: "For raw price you are right, and at steady load I would reconsider. I accepted the premium to avoid patching and managing hosts and to get rolling deploys and health-based replacement without building them. For a portfolio project the cost difference is small, and I would say the decision is operational, not financial." },
          ],
        },
        {
          id: 'iax-aws-arch-3',
          kind: 'open',
          bridge: 'Different angle: What is actually protecting the tasks? Walk me through the network.',
          interviewer: 'Which controls actually stop someone reaching the containers directly?',
          modelAnswer: `The tasks have no public IP and live in private subnets, so there is no route in from the internet. Security groups do the real enforcement: the task security group only allows the app port from the load balancer's security group, not from a CIDR range, and the load balancer group allows web traffic from the internet.`,
          keyPoints: [
            'Private subnets, no public IP on tasks; task SG allows the app port only from the ALB SG',
            'Egress is wide open; no VPC endpoints, no WAF, no custom NACLs',
            'Describe it as a baseline rather than hardened',
          ],
          extra: "If pushed: The honest limits: egress on both groups is open to everywhere, which is a pragmatic need because the database, Redis, Google and the email provider live on arbitrary internet addresses, but it means a compromised container could send data out. There are no VPC endpoints, no WAF, and no network ACLs beyond defaults. I would call it a sensible baseline, not a hardened network. Security group chain: internet to ALB SG on 443, ALB SG to ecs-tasks SG on the app port (SG-to-SG reference, not a CIDR), ecs-tasks SG egress open to the internet through the NAT. No VPC endpoints, so ECR, SSM and CloudWatch traffic also goes through the NAT, which adds cost.",
          pushbacks: [
            { challenge: "Open egress means a compromised container can reach anything. Why call that acceptable?", answer: "It is a known gap, not an endorsement. I opened egress because the database, Redis and Google are on arbitrary internet addresses. The improvement is VPC endpoints for AWS services, an egress allow-list or proxy where possible, and keeping the tasks free of secrets they do not need." },
          ],
        },
        {
          id: 'iax-aws-arch-4',
          kind: 'mcq',
          bridge: 'Now be specific: A quick one about the load balancer.',
          interviewer: 'With a 30 second health check interval, healthy threshold 2 and unhealthy threshold 3, how long can a broken task keep receiving traffic?',
          options: [
            { text: 'About 30 seconds.', why: 'That is one interval, but three consecutive failures are needed before it is marked unhealthy.' },
            { text: 'About 90 seconds: three failed checks at 30 second intervals.', why: 'Correct. And a new task needs two passing checks, so about 60 seconds, before it receives traffic.' },
            { text: 'About 5 seconds.', why: 'There is no such default in this configuration.' },
            { text: 'Until the next deploy.', why: 'An unhealthy target is removed from rotation, and ECS replaces unhealthy tasks.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'iax-aws-arch-5',
          kind: 'open',
          bridge: 'Let me test that: So where does it fall over? Single points of failure.',
          interviewer: 'Where are the single points of failure, and what is the HTTPS situation?',
          modelAnswer: `One NAT gateway in one availability zone serves both private subnets, so if that zone fails, the tasks in the other zone lose outbound access, including to the database and Redis. The database and Redis are single external dependencies, and Redis is on the path of every request. There is only one environment, which is production.`,
          keyPoints: [
            'Single NAT, external Postgres and Redis, Redis on the hot path, one environment',
            'Self-signed ALB certificate: needs a real domain and ACM certificate',
            'Tasks and ALB span two AZs',
            'Priority list is written down in PLAN.md',
          ],
          extra: "If pushed: On HTTPS: the load balancer certificate is self-signed because I have no domain yet, so browsers and fetch calls reject it. That is the first thing I would fix with a real domain and an ACM certificate, which also lets the app and API share a registrable domain for the cookies. Tasks and the load balancer span two availability zones, which is why those parts survive a zone failure. With one NAT in AZ a, losing AZ a breaks outbound access from both private subnets, because both route tables point to that NAT. One NAT per AZ costs about as much again per month plus data processing.",
          pushbacks: [
            { challenge: "You call it production-shaped, but a single NAT and a self-signed cert is a demo. Be honest.", answer: "I would say it is a deployed, working system with known gaps that are written down. The certificate and single NAT are the clearest ones. I am not claiming it would pass a production readiness review today, only that I know what such a review would find." },
          ],
        },
      ],
      takeaway: 'Be exact: Fargate behind an ALB in private subnets, CloudFront with a private bucket, external Postgres and Redis, and name the NAT, certificate and single-environment weaknesses yourself.',
    },
    {
      id: 'iax-terraform',
      title: 'Modular Terraform: state, locking and structure',
      level: 'core',
      setup: 'The resume says infrastructure was provisioned through modular Terraform. An infra engineer asks about modules, state, locking and how you know a plan is safe.',
      steps: [
        {
          id: 'iax-terraform-1',
          kind: 'open',
          interviewer: 'How is your Terraform organised, and why modules?',
          modelAnswer: `There are nine modules: networking, security groups, the load balancer, ECS, ECR, CloudFront and S3, parameter store, IAM and a certificate module. A single dev environment directory composes them, passing outputs from one into the inputs of the next, for example the VPC subnets into the load balancer and the ECS service.\n\nModules give me one place per concern, inputs and outputs as the interface, and the ability to add a second environment by composing the same modules with different variables. I do not have that second environment yet, which means some production-only rails guarded by an environment variable are dead code today.`,
          keyPoints: [
            'Nine modules; one environment directory composes them',
            'Outputs to inputs wiring is the interface between modules',
            'Second environment is the point of modules but does not exist yet',
          ],
          extra: "Wiring example: networking outputs private and public subnet ids; alb and ecs modules take them as inputs; security outputs security group ids consumed by both. A module cycle (A needs B's output and B needs A's) is the classic structural problem; the usual fix is moving the shared resource into its own module.",
        },
        {
          id: 'iax-terraform-2',
          kind: 'open',
          bridge: 'Next: Where is the state, and how is it locked?',
          interviewer: 'Where does the Terraform state live and how do you prevent two applies colliding?',
          modelAnswer: `Remote state in an S3 bucket, encrypted, under a key per environment. Locking is done with a DynamoDB table called terraform-locks, so two runs cannot write state at once. That is actually the only place DynamoDB appears in this project.\n\nI should add that DynamoDB locking is now deprecated in the S3 backend. Newer Terraform, from 1.10, can lock using a lock file in S3 itself with use_lockfile, so I would migrate to that and drop the table. And the state can contain sensitive values, so the bucket needs encryption, versioning and tight access. I create the secret parameters with a placeholder value for exactly that reason, so real secrets never enter state.`,
          keyPoints: [
            'S3 backend, encrypted, key dev/infrastructure/terraform.tfstate; DynamoDB table terraform-locks for locking',
            'DynamoDB locking is deprecated; use_lockfile needs Terraform 1.10 or later (verified in the Terraform S3 backend docs)',
            'State holds sensitive data; secret parameters are created as CHANGE_ME and set out of band',
            'All three infra workflow jobs pin Terraform 1.7.0, which predates use_lockfile (1.10), so the migration also means bumping CI: [confirm: which version you run locally]',
          ],
          extra: "Terraform 1.10 added native S3 locking via use_lockfile, which writes a .tflock object next to state; the DynamoDB arguments are deprecated in the S3 backend. Migration path: enable use_lockfile alongside dynamodb_table, run once, then drop the table. The infra workflows pin Terraform 1.7.0, so CI would need a bump first.",
          pushbacks: [
            { challenge: "You say DynamoDB is deprecated for locking, but your own repo uses it. Why should I trust your Terraform knowledge?", answer: "Because the repo predates the change and I am describing where it should go, not claiming it is already there. The migration is small: add use_lockfile, apply once, then drop the table." },
          ],
          code: { lang: "hcl", caption: "infra/environments/dev/backend.tf:8-23 (comments removed, bucket name elided)", source: "terraform {\n  backend \"s3\" {\n    bucket         = \"prod-terraform-state-...\"          # account id elided\n    key            = \"dev/infrastructure/terraform.tfstate\"\n    region         = \"us-east-1\"\n    dynamodb_table = \"terraform-locks\"\n    encrypt        = true\n  }\n}" },
        },
        {
          id: 'iax-terraform-3',
          kind: 'code-fill',
          bridge: 'Okay. Write the newer locking configuration.',
          interviewer: 'Fill in the S3 backend argument that enables native S3 state locking, and the one that is deprecated.',
          lang: 'hcl',
          template: `terraform {
  backend "s3" {
    bucket       = "my-state-bucket"
    key          = "dev/infrastructure/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    ___ = true
    # replaces the deprecated: ___ = "terraform-locks"
  }
}`,
          blanks: [['use_lockfile'], ['dynamodb_table']],
          explanation: 'use_lockfile enables locking with a lock file stored next to the state object in S3 (Terraform 1.10 or later). dynamodb_table is the older mechanism, now deprecated and slated for removal; the two can be set together during a migration.',
        },
        {
          id: 'iax-terraform-4',
          kind: 'open',
          bridge: 'Pushing on that: How do you know a change is safe to apply?',
          interviewer: 'How does a Terraform change get from your laptop to AWS, and what protects you from a bad one?',
          modelAnswer: `A pull request touching the infra directory runs formatting, validate and tfsec, and then a plan whose output is posted on the pull request. An apply is a manual workflow dispatch that runs behind a protected GitHub environment, which is designed to need an approval.\n\nWhat I know is weak: I cannot verify the environment's required reviewers from the repo, only in repository settings, so I would not claim the approval gate works until I have looked. And a single shared IAM role does both planning and applying. Splitting a read-only plan role from an apply role is the standard improvement.`,
          keyPoints: [
            'PR: fmt, validate, tfsec, plan commented on the PR; apply by workflow_dispatch behind the infra-apply environment',
            'Reviewer approval lives in repo settings; [confirm: that required reviewers are configured on the infra-apply and production environments]',
            'Shared role for plan and apply is a weakness; split a read-only plan role',
            'Read plans for destroy and replace actions',
          ],
          extra: "If pushed: I also read the plan for destroys and replacements, because a renamed resource looks like a destroy and a create. The plan-on-pr job posts the plan to the pull request; the apply path is workflow_dispatch with environment infra-apply. tfsec scans for known-bad patterns. Whether required reviewers are enforced is a repository setting. [confirm: environment protection rules in GitHub settings]",
          pushbacks: [
            { challenge: "If you cannot prove the approval gate exists, then there is effectively no gate.", answer: "That is a fair reading until I check the setting, and I would not claim a gate I cannot show. The workflow is designed to pause at the environment, and verifying the reviewer rule in GitHub settings is on my list. Until then I would describe it as designed to require approval." },
          ],
        },
        {
          id: 'iax-terraform-5',
          kind: 'open',
          bridge: 'Say more: The plan job on PRs. Does it work with your OIDC trust policy?',
          interviewer: 'Your plan job runs on pull requests but the OIDC role trusts only main. Does that work?',
          modelAnswer: `No, I believe that is a bug, and it is a good example of reading policy against token claims. The role's trust policy accepts only a subject claim for the main branch. A workflow triggered by a pull request presents a different subject, one for the pull request, so the role assumption should fail with a not authorized error at the configure credentials step.`,
          keyPoints: [
            'Trust policy sub is the main branch only; PR runs present a pull_request subject',
            'Fix: a separate read-only plan role that trusts pull_request, not a widened deploy role',
            'Say expected, not observed',
          ],
          extra: "If pushed: The fix is a deliberate choice, not a wildcard: either allow the pull request subject for a separate read-only plan role, or run the plan only on the main branch. I would not widen the deploy role to every ref. I have read the policy but not triggered that job to see the failure, so I would say expected, not observed.",
        },
      ],
      takeaway: 'Nine modules, S3 state with locking, the DynamoDB table is only the lock table (and deprecated in favour of use_lockfile), and read the trust policy against the real OIDC claims.',
    },
    {
      id: 'iax-oidc-secrets',
      title: 'OIDC from GitHub to AWS, and how secrets reach the container',
      level: 'deep',
      setup: 'A security engineer asks how CI authenticates to AWS without keys and how a database password gets into a running container.',
      steps: [
        {
          id: 'iax-oidc-secrets-1',
          kind: 'open',
          interviewer: 'How does your CI authenticate to AWS, and why no access keys?',
          modelAnswer: `GitHub Actions uses OIDC federation. The workflow requests a short-lived signed token from GitHub that carries claims about the repository and ref. AWS has an identity provider for GitHub, and an IAM role with a trust policy that accepts that provider and checks the audience and the subject claim, which names the repo and branch. The action exchanges the GitHub token for temporary credentials for that role.\n\nSo there are no long-lived keys in GitHub secrets to leak or rotate, and the credentials expire on their own. The control that matters is the subject condition in the trust policy.`,
          keyPoints: [
            'GitHub issues a short-lived OIDC token; AWS trusts the provider and the role condition',
            'Conditions: audience sts.amazonaws.com and subject repo:org/repo:ref:refs/heads/main',
            'No static keys; temporary credentials',
          ],
          extra: "The role's trust policy checks aud equals sts.amazonaws.com and sub matches repo:ORG/REPO:ref:refs/heads/main. A pull_request run presents sub repo:ORG/REPO:pull_request; an environment-bound job presents repo:ORG/REPO:environment:NAME.",
          pushbacks: [
            { challenge: "OIDC still means GitHub is trusted with AWS access. Isn't that just moving the secret?", answer: "It moves the trust, and that is the point: instead of a long-lived key that can leak and be used from anywhere, access requires a token minted for a specific repository and branch and expiring in minutes. The risk shifts to who can push to main or edit workflows, which is why the subject condition and branch protection matter." },
          ],
          code: { lang: "hcl", caption: "infra/modules/iam/main.tf:411-428 (trimmed)", source: "Condition = {\n  StringEquals = {\n    \"token.actions.githubusercontent.com:aud\" = \"sts.amazonaws.com\"\n  }\n  StringLike = {\n    \"token.actions.githubusercontent.com:sub\" = [\n      \"repo:${var.github_org}/${var.github_repo}:ref:refs/heads/main\"\n    ]\n  }\n}" },
        },
        {
          id: 'iax-oidc-secrets-2',
          kind: 'open',
          bridge: 'What could go wrong with that trust policy?',
          interviewer: 'What are the ways a trust policy like that can be too loose or too strict?',
          modelAnswer: `Too loose: a wildcard on the subject, like any repo or any ref, lets other branches, or in the worst case other repositories, assume the role. Too strict is what I have: the subject is pinned to main only, so a pull request run cannot assume the role at all.\n\nA second issue is blast radius. One role is shared by deploy, rollback, infrastructure and frontend workflows, with permissions for ECR, ECS, S3 and Terraform. If any workflow on main is compromised, it holds all of that. The better design is a role per job type, each with the least privilege it needs, and environment-based subjects for the ones that gate production.`,
          keyPoints: [
            'Loose: wildcard subject or missing repo condition',
            'Strict: pinned to main so PR jobs cannot assume it',
            'One shared role for all workflows is a blast-radius problem; split by job',
            'Third-party actions are not pinned to commit SHAs: [confirm: current state of pinning in the workflows before you claim it]',
          ],
          extra: "Hardening options: separate roles per job (plan read-only, deploy, infra apply), conditions on the environment claim for production, pinning third-party actions to commit SHAs, and a permissions block per job instead of workflow-wide id-token write.",
          pushbacks: [
            { challenge: "One role for everything is an obvious flaw. Why is it still like that?", answer: "Because it was the fastest way to get CI working and I tracked splitting it as an improvement rather than fixing it. It is one of the open items in my plan, and I would do it before adding collaborators." },
          ],
        },
        {
          id: 'iax-oidc-secrets-3',
          kind: 'open',
          bridge: 'Different angle: Now the runtime side. How does the database URL get into the container?',
          interviewer: 'How does DATABASE_URL get from your repo to a running container without being in the image or the repo?',
          modelAnswer: `Terraform creates SSM Parameter Store SecureString parameters, encrypted with a customer-managed KMS key, with a placeholder value, so the real secret never lands in code or in Terraform state. I set the real value out of band. The ECS task definition lists them in its secrets section, not its environment section, so ECS fetches them at task start and injects them as environment variables.\n\nThe key point is who does the fetching: the task execution role, which ECS uses to start the task, needs permission to read those parameters and decrypt with the key. The task role, which my application code runs as, does not need it.`,
          keyPoints: [
            'SecureString parameters, CMK-encrypted, created as CHANGE_ME; real values set out of band',
            'Task definition secrets section; injected at task start',
            'Execution role reads and decrypts; the task role is separate and does not',
            'A boot guard refuses to start if a value is still the placeholder',
          ],
          extra: "ECS secrets in a container definition take valueFrom pointing at an SSM parameter ARN. The execution role needs ssm:GetParameters and kms:Decrypt for the key; the task role is what the application code uses for its own AWS API calls.",
          pushbacks: [
            { challenge: "Anyone with ECS describe-task-definition access can see the parameter ARNs. Is that a leak?", answer: "They see where the secret lives, not its value; reading the value needs permission on the parameter and the key. That is still information worth restricting, and least-privilege IAM for who can describe task definitions is part of the same review." },
          ],
        },
        {
          id: 'iax-oidc-secrets-4',
          kind: 'mcq',
          bridge: 'Now be specific: Check the roles.',
          interviewer: 'Which IAM role needs permission to read SSM parameters so ECS can inject them as secrets?',
          options: [
            { text: 'The task role, because the app code reads them.', why: 'The app reads environment variables; it does not call SSM itself here.' },
            { text: 'The GitHub Actions OIDC role.', why: 'CI deploys the task; it does not fetch runtime secrets for the container.' },
            { text: 'The task execution role, which ECS uses to pull the image, write logs and fetch secrets before the container starts.', why: 'Correct. The task role is what the running application code assumes for its own AWS calls.' },
            { text: 'The ALB service role.', why: 'The load balancer plays no part in secret injection.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'iax-oidc-secrets-5',
          kind: 'open',
          bridge: 'Let me test that: And if a secret leaks? Rotation?',
          interviewer: 'Suppose the JWT signing secret leaks. What do you do, and what does your design make easy or hard?',
          modelAnswer: `First, treat it as an incident: a leaked signing secret lets someone forge tokens, but my design has a second check. Every access token is validated against a Redis session, so a forged token with a made-up session id is rejected, because no such session exists. That limits the damage, though an attacker who knows a real session id could forge tokens for it.`,
          keyPoints: [
            'Forged tokens still need a live Redis session id; this limits but does not remove the damage',
            'Rotation today invalidates everyone; key-id based dual verification would allow smooth rotation',
            'Commit history contains a leaked ALB private key and real account ids in policy files, per PLAN.md; know that before an interviewer finds it',
            '[confirm: that deployed secrets are long random values, and the rotation status of every secret mentioned in PLAN.md]',
          ],
          extra: "If pushed: Rotation: update the parameter, redeploy, which invalidates all issued tokens, so everyone logs in again. To avoid that I would support two verification keys during a transition, with a key id in the token header. I do not have that today. The secret must never be the example placeholder, so it has to be a long random value from the parameter store. PLAN.md notes an ALB private key committed to git history (commit 5f51608) and real account ids and SSO role ARNs in policy files; rotation or history purge is an open item. Know this before an interviewer runs git log.",
          pushbacks: [
            { challenge: "You call it a limited blast radius, but you just told me a key is in your git history.", answer: "I told you because it is true: a key that has been committed has to be treated as compromised and rotated, and removing it from the current tree does not help. The certificate in question is the self-signed ALB certificate, which is not a trust anchor for anything else, but I would still rotate it and purge or replace it." },
          ],
        },
      ],
      takeaway: 'OIDC replaces keys with a subject-conditioned trust policy; secrets reach the container through the execution role; know your own weak spots, including the leaked key in history.',
    },
    {
      id: 'iax-pipeline',
      title: 'From merge to traffic: the deploy pipeline',
      level: 'deep',
      setup: 'A DevOps interviewer wants the whole path from a merge to running containers, and then probes ordering, migrations and rollback.',
      steps: [
        {
          id: 'iax-pipeline-1',
          kind: 'open',
          interviewer: 'Walk me through what happens between merging to main and new code serving traffic.',
          modelAnswer: `A verify job lints, builds and runs the backend tests with a coverage gate, and the deploy job only starts if that passes. It builds the Docker image and pushes it tagged with the commit SHA, then waits for the ECR vulnerability scan. Only after the scan does it move the latest tag. Then it runs the database migration as a one-off Fargate task, and only then updates the service, which does a rolling deployment with a deployment circuit breaker that rolls back if new tasks never become healthy.\n\nThe frontend is a separate workflow: it builds, uploads hashed assets first, then index.html last, then invalidates CloudFront.`,
          keyPoints: [
            'Verify (lint, build, coverage-gated tests) then deploy',
            'Push SHA tag, wait for ECR scan, then move latest',
            'Migrations run as a one-off ECS task before the service update',
            'Rolling update with circuit breaker; frontend uploads hashed assets first and index.html last',
          ],
          extra: "Frontend flow is separate: three-phase S3 sync (hashed assets with long cache headers, then other files, then index.html with no-cache) followed by a CloudFront invalidation. The backend job is gated on its own verify job; Trivy runs at PR time and ECR scanning gates promotion.",
          code: { lang: "yaml", caption: ".github/workflows/deploy-backend.yml:123-130", source: "- name: Promote scanned image to latest\n  env:\n    ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}\n    IMAGE_TAG: ${{ github.sha }}\n  run: |\n    docker tag $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG $ECR_REGISTRY/$ECR_REPOSITORY:latest\n    docker push $ECR_REGISTRY/$ECR_REPOSITORY:latest" },
        },
        {
          id: 'iax-pipeline-2',
          kind: 'open',
          bridge: 'Next: Why wait for the scan before moving latest?',
          interviewer: 'Why does the order matter: SHA tag first, scan, then latest?',
          modelAnswer: `Because latest is a mutable pointer that autoscaling can use at any moment. If I pushed latest straight away and the scan then found a critical vulnerability, any task launched in between, by a scale-out or a replacement, would pull an unscanned image. By tagging with the SHA first and moving latest only after the scan, latest never points at an image I have not checked.\n\nThe honest caveat is that the ECR repository is not immutable on tags in this single environment, because the immutability setting is guarded by an environment equals prod condition that never fires. Immutable tags would be stronger.`,
          keyPoints: [
            'latest is mutable and autoscaling can pull it at any time',
            'Promote after the scan; deploy by SHA where possible',
            'ECR tag immutability is conditional on environment == prod, so it is off today',
          ],
          extra: "The scan step polls ECR describe-image-scan-findings, fails if the scan did not complete, and fails the deploy if any CRITICAL finding exists. Only after that does the workflow tag latest. ECR tag immutability would also stop latest-style moves, but is only enabled when environment equals prod.",
          pushbacks: [
            { challenge: "A scan of an image's packages tells you nothing about your own code. Why does that gate matter?", answer: "It only covers known vulnerabilities in the base image and installed packages, you are right, and it does not replace tests or code review. It is one gate among several, and the specific job it does here is making sure I never ship an image with a known critical package vulnerability." },
          ],
        },
        {
          id: 'iax-pipeline-3',
          kind: 'open',
          bridge: 'Okay. Why a one-off task for migrations, and what happens if the migration is bad?',
          interviewer: 'Why run migrations as a separate task, and what if one is destructive?',
          modelAnswer: `Running migrations in a one-off task before the service update means they run exactly once, not once per container at startup, so scaled-out tasks do not race each other, and a failed migration stops the deploy before any new code is serving. The task uses the same image, so the migration code and the application code match.`,
          keyPoints: [
            'One-off task: runs once, before new code serves traffic; fails the deploy early',
            'Rolling back code does not undo schema changes',
            'Expand then contract; migrations must be safe with the previous code running',
            'No down migrations',
          ],
          extra: "If pushed: The dangerous case is a destructive migration. Rolling back code does not roll back the database, so old code could run against a schema it does not understand. The discipline is expand then contract: add columns or tables in one release, deploy code that uses them, and only drop the old ones in a later release. My unique-constraint repair followed that shape. I do not have automated down migrations. The migration task runs the service's current task definition and network configuration with a command override. The service update only happens if the task exits 0. The migration therefore runs with the image of the service's current task definition, which matters for the rollback workflow discussion.",
          pushbacks: [
            { challenge: "Migrating before deploying means old code runs against the new schema. That sounds dangerous.", answer: "It is only safe if every migration is backward compatible, which is the expand-then-contract rule I follow: add first, deploy code that uses it, remove later. If I needed a breaking change, I would split it over two releases. The alternative of migrating after is worse, because new code would start against the old schema." },
          ],
          code: { lang: "bash", caption: ".github/workflows/deploy-backend.yml:140-149", source: "TASK_ARN=$(aws ecs run-task \\\n  --cluster $ECS_CLUSTER \\\n  --task-definition \"$TASK_DEF\" \\\n  --launch-type FARGATE \\\n  --network-configuration \"$NETWORK\" \\\n  --overrides '{\"containerOverrides\":[{\"name\":\"backend\",\"command\":[\"node\",\"dist/db/migrate.js\"]}]}' \\\n  --query 'tasks[0].taskArn' --output text)\naws ecs wait tasks-stopped --cluster $ECS_CLUSTER --tasks \"$TASK_ARN\"" },
        },
        {
          id: 'iax-pipeline-4',
          kind: 'oneword',
          bridge: 'Pushing on that: What stops a bad rollout automatically?',
          interviewer: 'What ECS service setting rolls a deployment back automatically when new tasks never become healthy? (two words)',
          accepted: ['circuit breaker', 'deployment circuit breaker', 'circuit-breaker'],
          explanation: 'The ECS deployment circuit breaker, enabled with rollback on, stops a rolling deployment that keeps failing to start healthy tasks and returns the service to the last good deployment. It does not help when the new code is healthy but wrong.',
        },
        {
          id: 'iax-pipeline-5',
          kind: 'open',
          bridge: 'Say more: So how do you roll back by hand? Have you ever done it?',
          interviewer: 'A healthy but wrong release is live. How do you roll back, and have you rehearsed it?',
          modelAnswer: `I have a rollback workflow, but I have never run it against a real bad release, and reading it, I believe it does not actually roll back. It registers a new task definition revision pointing at the old image but then calls update-service with force new deployment and no task definition argument, so the service keeps its current revision and redeploys the same code.`,
          keyPoints: [
            'Rollback workflow registers a revision but does not point the service at it',
            'Fix: pass the new revision ARN to update-service --task-definition',
            'Forward deploys must register their own revision afterwards',
            'Never rehearsed: say so',
          ],
          extra: "If pushed: The fix is to capture the new revision's ARN and pass it with the task-definition option. And then a second problem appears: the service is pinned to that revision, so the next forward deploy must also register its own revision, otherwise it keeps running the old SHA. So my honest answer is that rollback is the part I trust least, and a rehearsal would be the first thing I do. Why rollback needs a task definition revision: the revision pins the image and environment, and the service references one revision. Since forward deploys only force a new deployment of the service's current revision, the pipeline and the rollback workflow disagree about how versions are identified.",
          pushbacks: [
            { challenge: "You are sure it does not roll back, but you have never run it. That is speculation.", answer: "It is a reading of the commands and of how ECS defines force new deployment, so I label it expected, not observed. Running the workflow against a harmless change is the cheap way to settle it, and I would do that before relying on it." },
          ],
          code: { lang: "bash", caption: ".github/workflows/rollback.yml (Update ECS task definition step, trimmed)", source: "aws ecs register-task-definition --cli-input-json \"$NEW_TASK_DEF\"\n\n# Update service\naws ecs update-service \\\n  --cluster $ECS_CLUSTER \\\n  --service $ECS_SERVICE \\\n  --force-new-deployment" },
        },
      ],
      takeaway: 'Scan before latest, migrate once in a one-off task, let the circuit breaker catch unhealthy rollouts, and admit the rollback workflow is the least trusted part.',
    },
    {
      id: 'iax-debug-rollback',
      title: 'Debug: the rollback workflow goes green and nothing rolls back',
      level: 'deep',
      setup: 'rollback.yml checks out a commit, finds or rebuilds the SHA-tagged image, registers a new task definition revision with that image, calls update-service with force new deployment and waits for stability. Reading it, you expect that after a bad release the same bad code would still be running. This was found by reading the workflow; it has not been run against a bad release.',
      steps: [
        {
          id: 'iax-debug-rollback-1',
          kind: 'code-bug',
          interviewer: 'If the new revision exists and points at the old SHA, why would the service still run the bad build? Click the line that is wrong or missing.',
          code: {
            lang: 'bash',
            caption: 'rollback.yml backend step, trimmed.',
            source: `NEW_TASK_DEF=$(echo $TASK_DEF | jq --arg IMAGE "$IMAGE" '.containerDefinitions[0].image = $IMAGE | del(.taskDefinitionArn, .revision, .status)')
aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service \\
  --cluster $ECS_CLUSTER \\
  --service $ECS_SERVICE \\
  --force-new-deployment`,
          },
          bugLines: [3, 6],
          explanation: 'update-service is called without --task-definition, so ECS redeploys the service\'s current revision, which still runs the bad image. Registering a revision creates it but does not point the service at it, and the register output (the new ARN) is never captured. Pass --task-definition with the new ARN.',
          fixedSource: `NEW_TD_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service \\
  --cluster $ECS_CLUSTER \\
  --service $ECS_SERVICE \\
  --task-definition "$NEW_TD_ARN"`,
        },
        {
          id: 'iax-debug-rollback-2',
          kind: 'open',
          bridge: 'Explain it as you would to the team.',
          interviewer: 'Explain why force-new-deployment alone did not roll back.',
          modelAnswer: `A task definition revision is a versioned record, and the service points at exactly one. Registering a new revision adds revision N plus one, but the service still references revision N. Force new deployment means start a new deployment without changing the service definition, for example to pick up a newer image under the same tag. So it restarted the same revision.\n\nThe task-definition option is the one that changes what runs, and it triggers a deployment by itself.`,
          keyPoints: [
            'The service references one revision; registering a new one does not switch it',
            'force-new-deployment redeploys the current revision',
            '--task-definition changes the revision and triggers a deployment',
            'Fix exposes the pinned-service trap; forward deploys should register per deploy',
          ],
          extra: "If pushed: Once I fix it, a new problem appears. The service is now pinned to a SHA revision, so the next forward deploy, which only forces a new deployment, keeps running the pinned old image. The real fix is for the forward deploy to register its own revision every time, so rollback and deploy use one mechanism. AWS CLI docs: update-service --force-new-deployment starts a new deployment without any service definition changes, and --task-definition changes which revision runs and triggers a deployment. ignore_changes on the Terraform side prevents Terraform from reverting a pinned revision.",
          pushbacks: [
            { challenge: "Why not simply tag the old image as latest and force a deployment? That would work today.", answer: "It would, and it is the quick fix, but it mutates a shared tag and loses the audit trail of which image was running. A SHA-pinned task definition is explicit and reversible. In a hurry I might use the latest trick, but I would call it a workaround." },
          ],
        },
        {
          id: 'iax-debug-rollback-3',
          kind: 'mcq',
          bridge: 'Different angle: What is still wrong with it as a rollback tool?',
          interviewer: 'Even after the fix, which limitation does this workflow not address?',
          options: [
            { text: 'Migrations are forward-only, so code can be rolled back across a destructive schema change with no way to undo it.', why: 'Correct: rolling back code never reverses the database; it is safe only if everything since that commit was additive.' },
            { text: 'The commit_sha input is a string.', why: 'A string is fine; the concern is how it is used in a shell script, a separate injection point.' },
            { text: 'ECR cannot store more than one image.', why: 'ECR stores many; lifecycle rules decide how many are kept.' },
            { text: 'GitHub cannot run two workflows.', why: 'Nothing prevents it.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'iax-debug-rollback-4',
          kind: 'open',
          bridge: 'Now be specific: And the frontend half of this workflow?',
          interviewer: 'The frontend rollback does a rebuild and one S3 sync. What regresses compared with a forward deploy?',
          modelAnswer: `The frontend has no artifact store, so rollback checks out the old commit, rebuilds with the current API URL, and runs one sync with delete. Compared with the forward deploy, the sync loses the cache-control headers and the hashed-assets-first, index-last ordering. Worse, delete removes every chunk not in the old build, including chunks that already-open browser tabs still lazy-load, and because CloudFront's single-page fallback returns index.html with a 200 for a missing file, those tabs get HTML where they expected JavaScript and fail with an unexpected token error.\n\nA safer design keeps each build under a versioned prefix or as a workflow artifact and promotes by copying that build's index.html, leaving hashed chunks in place.`,
          keyPoints: [
            'Rebuild from source rather than promote an artifact',
            'Single sync --delete: no cache headers, no ordering, removes chunks open tabs need',
            'SPA fallback serves index.html as 200 for missing JS: Unexpected token <',
            'Better: versioned builds and promote index.html only',
          ],
          extra: "aws s3 sync --delete removes objects absent from the source. Hashed Vite chunks from the newer build disappear, so an open tab that lazy-loads one gets the SPA fallback, index.html served with status 200, and the browser reports Unexpected token <.",
          pushbacks: [
            { challenge: "Surely not many users would hit that. Is this really worth worrying about?", answer: "For a handful of users, no, but it is the classic stale-tab failure and it is cheap to avoid by not deleting recent chunks. The point I would make in review is that rollbacks happen under pressure, so the safest behaviour should be the default." },
          ],
        },
        {
          id: 'iax-debug-rollback-5',
          kind: 'open',
          bridge: 'Let me test that: How would you prove a rollback works before you need it?',
          interviewer: 'How do you test a rollback workflow without a real incident?',
          modelAnswer: `Rehearse it deliberately on a schedule. Deploy a harmless visible change, such as a version string on the health endpoint, then roll back to the previous commit and verify from outside that the version string changes back, not just that the workflow is green. Green only means the commands ran.\n\nI would also check that the rollback and the forward deploy leave the service in a consistent state, so a deploy after a rollback does what I expect, and that the migration step is not rerun against a schema from a later release.\n\nThat verify-from-outside habit is the real lesson: a workflow that reports success is not evidence that the behaviour changed.`,
          keyPoints: [
            'Rehearse with a visible version marker and verify from outside',
            'Green workflow is not evidence of a behaviour change',
            'Test the deploy after a rollback too',
          ],
          extra: "Verification from outside: add a build identifier to an endpoint or response header, deploy, roll back, and poll it. For infrastructure workflows, a periodic rehearsal in a non-production environment is the standard approach; here the only environment is production, which makes rehearsal itself a risk.",
          pushbacks: [
            { challenge: "You only have production. How can you rehearse a rollback safely?", answer: "With a trivially reversible change such as a version string, and in a quiet period. Realistically, the right answer is a second environment, which is on my list. Until then I would accept that rehearsal carries a small risk and keep the change harmless." },
          ],
        },
      ],
      takeaway: 'Registering a task definition revision does not switch the service to it; --task-definition does. Verify rollbacks from outside, not from a green check.',
    },
    {
      id: 'iax-debug-logs',
      title: 'Debug: the logs were a credential store',
      level: 'deep',
      setup: 'While reviewing CloudWatch you notice bearer tokens and cookies in request logs. You must contain it, fix the root cause and prove it stays fixed.',
      steps: [
        {
          id: 'iax-debug-logs-1',
          kind: 'open',
          interviewer: 'You open CloudWatch and see Authorization headers and cookies in the log lines. What do you do?',
          modelAnswer: `First I treat it as a credential exposure, not a logging bug. Anyone with log read access could replay a session, so containment comes first: revoke sessions, since deleting a session in Redis kills its access token immediately, and rotate signing secrets if they could have been exposed. Sessions are the cheap lever.\n\nThen the root cause: pino-http's default serialisers write full request and response headers, so Authorization, Cookie and Set-Cookie went to CloudWatch. There was a second leak too: the email fallback logged live password reset URLs.`,
          keyPoints: [
            'Contain first: revoke sessions; rotate secrets if exposed',
            'Root cause: default serialisers log full headers',
            'Second leak: reset URLs logged by the email fallback',
            'Fix: redact paths and a test',
          ],
          extra: "If pushed: The fix is redact paths in the logger for the authorization and cookie request headers and the set-cookie response header, and the email provider now logs only the message type. Then I test it. pino-http by default logs req.headers including authorization and cookie, and res.headers including set-cookie. Redaction uses fast-redact paths; path casing matters because Node lowercases header names. The email provider's fallback also logged live reset URLs, now it logs only the message type.",
          pushbacks: [
            { challenge: "Revoking everyone's sessions is a heavy response for a log leak. Was it justified?", answer: "Depends on who could read the logs. If only me, rotating may be enough; if anyone else had access, sessions are replayable and revocation is cheap, since deleting them in Redis kills the tokens immediately. The cost is users signing in again, which I would accept over a replayable credential." },
          ],
          code: { lang: "typescript", caption: "backend/src/utils/logger.ts:7-17 (trimmed)", source: "const REDACT_PATHS = [\n  \"req.headers.authorization\",\n  \"req.headers.cookie\",\n  'res.headers[\"set-cookie\"]',\n];\n\npino({ level, redact: { paths: REDACT_PATHS, censor: \"[Redacted]\" } }, destination);" },
        },
        {
          id: 'iax-debug-logs-2',
          kind: 'code-bug',
          bridge: 'Next: Someone sent this fix. Does it work?',
          interviewer: 'The redaction config looks right. Which line matches nothing?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/utils/logger.ts, with one line broken.',
            source: `const REDACT_PATHS = [
  "req.headers.Authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];`,
          },
          bugLines: [2],
          explanation: 'Node lowercases incoming header names, so the logged key is authorization and a capitalised path never matches; the bearer token still reaches CloudWatch. The real path is req.headers.authorization. This is why a test that logs a request and asserts the output contains the redaction marker matters more than reading the config.',
          fixedSource: `  "req.headers.authorization",`,
        },
        {
          id: 'iax-debug-logs-3',
          kind: 'mcq',
          bridge: 'Okay. What does the fix not undo?',
          interviewer: 'After the redaction fix ships, what is still true about the already-written logs?',
          options: [
            { text: 'Old entries may still contain tokens until retention expires them, so sessions from that window should be treated as exposed and revoked.', why: 'Correct. Retention is a few days in the example config and refresh tokens last 7 days, so revoking sessions is the real remediation.' },
            { text: 'Nothing: the fix retroactively masks old entries.', why: 'Redaction applies at write time; it does not rewrite existing log events.' },
            { text: 'The access tokens in them are permanently valid.', why: 'Access tokens last 15 minutes and also die when their session is deleted.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'iax-debug-logs-5',
          kind: 'open',
          bridge: 'Pushing on that: How do you know it stays fixed?',
          interviewer: 'How do you prove redaction works and keep it working?',
          modelAnswer: `A unit test. The logger factory accepts a destination stream, so the test builds a logger writing to an in-memory stream, logs a request-shaped object with an authorization header, a cookie and a set-cookie, and asserts the output contains the redaction marker and does not contain the secret strings. There is a logger test file for exactly that.\n\nI also keep logs as JSON everywhere, including development, so what I see locally is what ships to CloudWatch.`,
          keyPoints: [
            'Test with an in-memory destination and assert [Redacted] and absence of secrets',
            'JSON logs in development too',
            'Redaction is path-based; new sensitive fields need new paths',
            '4xx at error severity is noisy; use warn',
          ],
          extra: "If pushed: A limitation I would name: redaction is a path allow-list, so a new sensitive field in some other place, a token in a query string or body, is not covered automatically. I would add paths when I add the feature and keep tokens out of URLs that get logged. Also every error logs at error severity including routine 4xx, which is noisy; I would drop those to warn. Test sketch: create a pino logger with a Writable destination, log { req: { headers: { authorization: 'Bearer x', cookie: 'refresh=y' } } }, parse the output line and assert the values equal [Redacted]. Add a negative control that a non-sensitive header is untouched.",
          pushbacks: [
            { challenge: "Path-based redaction misses anything new. Why not log nothing sensitive in the first place?", answer: "Both, ideally. Not logging request bodies and headers wholesale is stronger, and I would restrict the serializer to an allow-list of fields. Redaction is the safety net for what slips through, and I would keep a test so a regression fails the build." },
          ],
        },
      ],
      takeaway: 'Log redaction is a security control: contain first, fix the root cause, and test with a real captured line, since a case-mismatched path fails silently.',
    },
    {
      id: 'iax-debug-localhost',
      title: 'Debug: production booted pointing at localhost',
      level: 'core',
      setup: 'A production task is running and looks healthy, but reset emails link to localhost and database calls behave oddly. A missing variable fell back to a development default.',
      steps: [
        {
          id: 'iax-debug-localhost-1',
          kind: 'open',
          interviewer: 'Production is up but reset links point at localhost:5173. How do you find the cause and stop it recurring?',
          modelAnswer: `The symptom says a default won. The config module gives local-development defaults to several variables: Redis defaults to localhost, the frontend URLs default to localhost on 5173, and an unset database URL makes the pg client connect to localhost. Those defaults let development work with no setup, and in production each is a silent failure.`,
          keyPoints: [
            'Dev-convenience defaults are silent failures in production',
            'Class of bug; fix is fail-fast at boot',
            'Guard checks required keys, the CHANGE_ME placeholder and localhost URLs',
            'Exit code 1 with the list of problems',
          ],
          extra: "If pushed: So the cause is a class of bug, not one line: convenient defaults that are failure modes in production. The fix is to fail fast: a production config guard that runs at boot and refuses to start, exiting with code one, if required keys are missing or still the placeholder, or if URL values point at localhost, and logs which problems it found. Terraform creates the secret parameters as CHANGE_ME, and the guard treats that as unset. Pieces: findProductionConfigProblems(env) returns strings and index.ts exits with code 1 if the list is non-empty; Terraform creates SecureString parameters with CHANGE_ME so real values are set outside state; app.config.ts has the local defaults that make development work with no setup.",
          pushbacks: [
            { challenge: "Failing to boot means a bad config takes the service down. Isn't a degraded service better than none?", answer: "For a misconfigured deploy, no: a task that boots against localhost is broken in a way that is hard to see, while a task that refuses to start fails the deployment, and the circuit breaker keeps the previous version serving. A loud, early failure is the safer one." },
          ],
          code: { lang: "typescript", caption: "backend/src/config/production-config.ts:5-27 (trimmed and reflowed)", source: "const REQUIRED_IN_PRODUCTION = [\n  \"DATABASE_URL\", \"REDIS_URL\", \"RESEND_API_KEY\", \"METRICS_AUTH_TOKEN\",\n  \"FRONTEND_ORIGIN\", \"FRONTEND_PASSWORD_RESET_URL\", \"FRONTEND_EMAIL_VERIFICATION_URL\",\n] as const;\n\nconst PLACEHOLDER = \"CHANGE_ME\";\nconst LOCALHOST = /\\/\\/(localhost|127\\.0\\.0\\.1)([:/]|$)/;" },
        },
        {
          id: 'iax-debug-localhost-2',
          kind: 'code-bug',
          bridge: 'Say more: Here is the guard entry point. It shipped and the problem persisted.',
          interviewer: 'Which line makes the guard useless in production?',
          code: {
            lang: 'typescript',
            caption: 'Modelled on backend/src/config/production-config.ts, with one line broken.',
            source: `export const findProductionConfigProblems = (env: NodeJS.ProcessEnv): string[] => {
  if (env.NODE_ENV === "production") {
    return [];
  }

  const missing = REQUIRED_IN_PRODUCTION.filter((key) => !env[key] || env[key] === PLACEHOLDER);
  const local = MUST_NOT_BE_LOCALHOST.filter((key) => LOCALHOST.test(env[key] ?? ""));
  return [...missing, ...local];
};`,
          },
          bugLines: [2],
          explanation: 'The condition is inverted: in production it returns an empty list, so the guard reports no problems exactly where it must. The real code returns early only when NODE_ENV is not production. A unit test that passes a production environment with a missing key would have caught it.',
          fixedSource: `  if (env.NODE_ENV !== "production") {`,
        },
        {
          id: 'iax-debug-localhost-3',
          kind: 'open',
          bridge: 'What is the weakness of keying everything on NODE_ENV being exactly production?',
          interviewer: 'The guard and the error handler both key on NODE_ENV equals production. What can go wrong?',
          modelAnswer: `A different value silently bypasses everything. If NODE_ENV is staging or development in the deployed container, the boot guard returns no problems, Swagger docs are mounted, and 500 responses include the raw error message. In fact the example tfvars file sets node_env to development, so copying it as-is would disable all of that.\n\nThe fix is to validate NODE_ENV against an allow-list at startup, development, test, staging or production, and fail on anything else, and to gate security-sensitive behaviour on explicit settings, not on a string that is not production.`,
          keyPoints: [
            'Exclusion checks fail open: any other value disables the guard',
            'The tfvars example sets node_env to development: a trap',
            'Validate NODE_ENV against an allow-list at boot',
          ],
          extra: "Express sets NODE_ENV-dependent behaviour (view caching, error output) and many libraries branch on it. The tfvars example sets node_env to development; the variable's own default is production. An allow-list validation can use a Zod enum at config load.",
          pushbacks: [
            { challenge: "Anyone deploying to production sets NODE_ENV correctly. You are over-engineering.", answer: "Usually yes, until a copied example file or a staging environment gets it wrong, which is exactly what the example tfvars does today. The check costs a few lines and removes a whole class of silent failures." },
          ],
        },
        {
          id: 'iax-debug-localhost-4',
          kind: 'mcq',
          bridge: 'Different angle: What should the container do when the guard finds a problem?',
          interviewer: 'The guard finds DATABASE_URL still equal to CHANGE_ME. What is the right behaviour?',
          options: [
            { text: 'Log a warning and keep starting so the load balancer sees a healthy task.', why: 'That is the original failure: a healthy-looking task doing the wrong thing.' },
            { text: 'Log every problem and exit with a non-zero code, so ECS never marks the task healthy and the circuit breaker can roll the deploy back.', why: 'Correct. A deploy that cannot start is a visible failure; a deploy that starts misconfigured is a silent one.' },
            { text: 'Fall back to a default database.', why: 'Falling back is how production ended up pointing at localhost.' },
            { text: 'Retry forever inside the process.', why: 'A misconfiguration does not fix itself; retrying hides it.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'iax-debug-localhost-5',
          kind: 'open',
          bridge: 'Now be specific: What test would have caught the inverted condition?',
          interviewer: 'Write the test you wish you had.',
          modelAnswer: `A table-driven unit test on the pure function, since it takes the environment as an argument rather than reading process env. Cases: production with everything valid returns no problems; production with a missing key returns that key; production with the placeholder returns it; production with a localhost URL returns it; and non-production returns nothing.\n\nThe inverted condition fails the second case immediately. Because the function is pure, no container is needed. I also add one boot-level test that the process exits non-zero when the function returns problems, because a correct check that nobody acts on is the same failure.`,
          keyPoints: [
            'Pure function taking env as an argument is trivially testable',
            'Table cases: valid, missing, placeholder, localhost, non-production',
            'Also test that boot exits non-zero on problems',
          ],
          extra: "Test cases for findProductionConfigProblems: valid env returns empty; each required key missing returns that key; CHANGE_ME counts as missing; localhost and 127.0.0.1 URLs flagged; NODE_ENV=development returns empty. Inverting the first condition fails the missing-key case in production at once.",
        },
      ],
      takeaway: 'Defaults that help in development are failure modes in production: fail fast at boot, validate NODE_ENV, and test the guard on a production-shaped input.',
    },
    {
      id: 'iax-debug-cookie',
      title: 'Debug: login works but a reload signs you out (the cross-site cookie)',
      level: 'deep',
      setup: 'Expected, not observed: reading the config, you predict that in the deployed topology (SPA on CloudFront, API on the load balancer hostname) login works but a reload signs the user out, while localhost is fine. It follows from how browsers treat cookies; nobody has watched it happen.',
      steps: [
        {
          id: 'iax-debug-cookie-1',
          kind: 'open',
          interviewer: 'Suppose login succeeds in the deployed environment but a reload always signs the user out. Where do you start?',
          modelAnswer: `On reload the in-memory access token is gone, so the app calls the refresh endpoint and relies on the httpOnly cookie. If that fails, the user lands on sign-in. So the question is whether the cookie reaches the API. I open the Network tab and look at the refresh request: does it carry the cookie header, and does the login response's Set-Cookie get stored.`,
          keyPoints: [
            'Reload loses the in-memory token, so silent refresh depends on the cookie',
            'Check whether the refresh request carries the cookie',
            'Hypothesis: cross-site request plus SameSite Lax means no cookie',
            'Honest status: reasoned, [confirm: whether you have reproduced this in a browser against the deployed environment]',
          ],
          extra: "If pushed: My hypothesis is topology: the app and the API are on different registrable domains, and my cookie is SameSite Lax. Browsers do not send Lax cookies on cross-site fetch or XHR requests, so refresh arrives with no cookie and returns 401. On localhost both are the same site, so it works. I would call that an expectation until I have watched it in a browser. Cookie attributes come from config: httpOnly, secure (outside development), sameSite, path and domain, with a 7 day maxAge hard-coded in the controller independent of JWT_REFRESH_TOKEN_EXPIRES_IN. A cookie without a Domain attribute is host-only and is not shared between app. and api. subdomains.",
          pushbacks: [
            { challenge: "You have not reproduced this, so how do you know it is broken?", answer: "I do not know, and I say expected rather than observed. The reasoning is how browsers treat SameSite Lax on cross-site requests and the fact that the two hosts are different sites. Ten minutes in the browser network panel would settle it, which is why that is the first thing I would do." },
          ],
          code: { lang: "typescript", caption: "backend/src/controllers/auth.controller.ts:34-43", source: "const setRefreshTokenCookie = (res: Response, refreshToken: string): void => {\n  res.cookie(config.COOKIE.REFRESH_TOKEN_NAME, refreshToken, {\n    httpOnly: config.COOKIE.HTTP_ONLY,\n    secure: config.COOKIE.SECURE,\n    sameSite: config.COOKIE.SAME_SITE,\n    path: config.COOKIE.PATH,\n    domain: config.COOKIE.DOMAIN,\n    maxAge: 7 * 24 * 60 * 60 * 1000,\n  });\n};" },
        },
        {
          id: 'iax-debug-cookie-2',
          kind: 'mcq',
          bridge: 'Let me test that: Pick the fix.',
          interviewer: 'Which is the clean fix?',
          options: [
            { text: 'Put the app and API under one registrable domain, for example app and api subdomains, set the cookie domain to the parent, keep Lax and verify in a browser.', why: 'Correct. It also removes the CORS preflight tax. It needs a real domain and certificate first.' },
            { text: 'Set SameSite=None on the refresh cookie and nothing else.', why: 'It can work cross-site, but it reopens CSRF on cookie-authenticated endpoints, and browser restrictions on cross-site cookies make it unreliable.' },
            { text: 'Store the refresh token in localStorage instead.', why: 'That removes httpOnly protection and exposes the long-lived token to any XSS.' },
            { text: 'Disable credentials in CORS.', why: 'Then the cookie would not be sent at all.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'iax-debug-cookie-3',
          kind: 'open',
          bridge: 'Next: You said SameSite=None reopens CSRF. Explain, and is the refresh endpoint exposed?',
          interviewer: 'Why does SameSite=None reopen CSRF, and is /auth/refresh CSRF-able under Lax?',
          modelAnswer: `With None the browser attaches the cookie to cross-site requests, so a malicious page can make the victim's browser POST to my API with the cookie. Under Lax a cross-site POST does not carry it, so refresh is not CSRF-able today: a forged request arrives with no cookie, and CORS stops the attacker's page reading the response.\n\nIf I did need None, I would add a defence for the cookie endpoints: check the Origin header against an allow-list and require a custom header, which a cross-site form cannot set. But I would prefer fixing the topology with a shared parent domain.`,
          keyPoints: [
            'None sends the cookie on cross-site requests; Lax does not on cross-site POSTs',
            'Under Lax, refresh is not CSRF-able; CORS blocks reading the response',
            'If None is unavoidable: origin allow-list check and a required custom header',
          ],
          extra: "Lax cookies are sent on top-level GET navigations from other sites, not on cross-site POST, fetch or XHR. With SameSite=None the browser also requires Secure, and browsers are tightening third-party cookie handling, so None is not a dependable cross-site design.",
        },
        {
          id: 'iax-debug-cookie-4',
          kind: 'open',
          bridge: 'Okay. There was also a conflict about where the cookie domain gets set. What is that?',
          interviewer: 'You mentioned two sources of truth for the cookie domain. What does that mean in practice?',
          modelAnswer: `The cookie domain can be set in more than one place. The app config reads it from an environment variable that defaults to unset, the Terraform environment also sets a value for the task, and a helper shell script updates URLs after a deploy and can write its own value. If they disagree, the cookie is set for a host that does not match what the browser expects, and it is silently dropped.\n\nThe rule I would apply is one source of truth: Terraform sets it, the app reads it, and no script patches it. Everything the browser sees should be derived from one variable so there is nothing to drift.`,
          keyPoints: [
            'Domain comes from app config default, Terraform and a post-deploy script',
            'Mismatched cookie domain means the browser drops the cookie silently',
            'Single source of truth, no scripts that patch infrastructure state',
          ],
          extra: "The sources of the cookie domain named in the repo guide: app.config.ts reads COOKIE_DOMAIN (default unset), infra/environments/dev/main.tf sets a task value, and infra/scripts/update-urls.sh can also write one. Verify the current state before describing it. [confirm: which of these is live today]",
          pushbacks: [
            { challenge: "A script that patches infrastructure after deploy is a smell, but is it really a cause of the cookie bug?", answer: "Not proven to be the cause. It is a cause of ambiguity: when two places can set the same value, you cannot tell which one the running task has. I would first check the task definition's actual environment, then remove the duplicate source." },
          ],
        },
        {
          id: 'iax-debug-cookie-5',
          kind: 'open',
          bridge: 'Pushing on that: So you shipped something you believe is broken in production. Explain.',
          interviewer: 'Why have you not already fixed it?',
          modelAnswer: `Because the proper fix needs a decision I deferred: buying a domain so that app and api share a registrable parent, with a real ACM certificate replacing the self-signed one. A workaround with SameSite None would trade one problem for a security regression, so I did not do that.\n\nI have it first on my written list of open items. And before I fix it I want to verify it, because everything I have said is a prediction from how browsers treat cookies. It takes ten minutes: load the deployed app, sign in, reload and read the network panel.`,
          keyPoints: [
            'Needs a real domain and certificate; workaround would weaken security',
            'Verify first: ten minutes in the browser network panel',
            'Lesson: design domain topology before choosing SameSite',
            'Do not claim it is fixed',
          ],
          extra: "If pushed: The lesson I take is to decide domain topology before choosing cookie attributes, at the start of the project. Domain options: a registered domain with app. and api. under it and a Domain=.example.com cookie; or CloudFront in front of both with an /api/* behaviour that forwards cookies and disables caching, which makes them the same origin.",
          pushbacks: [
            { challenge: "A domain costs a few euros. Why have you not just bought one?", answer: "It is not the cost, it is that it triggers a chain of work I had not scheduled: DNS, an ACM certificate, new CORS and cookie values, and re-testing OAuth redirect URIs. I deferred it, and that is a decision I would own rather than excuse." },
          ],
        },
      ],
      takeaway: 'Cookies follow the browser site model, not your intentions. Same registrable domain, Lax, and verify in a real browser before claiming it works.',
    },
    {
      id: 'iax-frontend-session',
      title: 'The React app: silent session restore and the refresh interceptor',
      level: 'core',
      setup: 'A frontend-leaning interviewer asks how the single-page app stays signed in when the access token lives only in memory, and what your axios interceptor does when many requests fail at once.',
      steps: [
        {
          id: 'iax-frontend-session-1',
          kind: 'open',
          interviewer: 'The access token is only in memory. What happens when I reload the page?',
          modelAnswer: `The token is gone, so on boot the app calls the refresh endpoint. The browser sends the httpOnly refresh cookie automatically, the server rotates it and returns a new access token in the body, and the app stores that in a small Zustand store, in memory only, with no persistence middleware. Then it fetches the current user and renders the protected routes. If the refresh fails with an auth error, the route guard sends the user to sign-in, keeping a return URL that I sanitise to prevent open redirects.`,
          keyPoints: [
            'Boot: call /auth/refresh with the cookie, store the access token in Zustand only',
            'No persist middleware; token never in localStorage',
            'Return URL is sanitised against open redirects',
            'Cost: extra round trip; depends on the cookie reaching the API',
          ],
          extra: "If pushed: The cost is one extra network round trip on every load, and it depends on the cookie actually reaching the API, which is the cross-site topology issue I know about. Route guards redirect unauthenticated users to /sign-in with a returnUrl; the returnUrl is validated so it must be a relative path, which prevents open redirects. TanStack Query holds server state; Zustand holds only the access token.",
        },
        {
          id: 'iax-frontend-session-2',
          kind: 'open',
          bridge: 'Say more: The access token expires after fifteen minutes. Five requests fire at the same time and all get 401. What happens?',
          interviewer: 'Five requests fail with 401 at the same instant. Walk me through your interceptor.',
          modelAnswer: `The first 401 flips an is-refreshing flag and calls the refresh endpoint. The other four see the flag and wait in a queue instead of refreshing. When the refresh returns, I store the new token, replay the queued requests with it, and retry the original. If the refresh fails, everyone in the queue is rejected, auth state is cleared and the user goes to sign-in.`,
          keyPoints: [
            'Single-flight refresh: one call, others queued and replayed',
            'Required because of single-use rotation and reuse detection',
            'Cross-tab collision remains',
            'On refresh failure, reject the queue, clear auth, redirect',
          ],
          extra: "If pushed: The reason this matters is my own backend: refresh tokens are single use with reuse detection, so five parallel refreshes carrying the same cookie would make four of them look like theft and destroy the session. Single-flight is not an optimisation here, it is required for correctness. It only protects within one tab; two tabs can still collide. Pattern: module-level isRefreshing flag and a failedQueue array. The refresh call goes through plain axios, not the API instance, so it does not trigger the interceptor recursively, and the interceptor refuses to retry a request to /auth/refresh itself.",
          pushbacks: [
            { challenge: "A module-level flag is global mutable state. What if the refresh hangs?", answer: "Then everything queued waits, which is a real risk. I would add a timeout to the refresh call so it fails and rejects the queue, and I would make the flag a promise so late arrivals simply await the same in-flight call. That also removes the manual queue." },
          ],
          code: { lang: "typescript", caption: "client/src/lib/axios-client.ts:84-102 (trimmed)", source: "if (isRefreshing) {\n  return new Promise((resolve, reject) => {\n    failedQueue.push({\n      resolve: (token: string) => {\n        originalRequest.headers.Authorization = `Bearer ${token}`;\n        resolve(API(originalRequest));\n      },\n      reject: (err: unknown) => reject(err),\n    });\n  });\n}\n\noriginalRequest._retry = true;\nisRefreshing = true;" },
        },
        {
          id: 'iax-frontend-session-3',
          kind: 'code-bug',
          bridge: 'Here is a simplified interceptor from a pull request. What is wrong?',
          interviewer: 'Which line breaks the refresh protocol under concurrency?',
          code: {
            lang: 'typescript',
            caption: 'A simplified interceptor without the single-flight guard.',
            source: `API.interceptors.response.use(undefined, async (error) => {
  if (error.response?.status !== 401) return Promise.reject(error);

  const { data } = await axios.post(baseURL + "/auth/refresh", {}, { withCredentials: true });
  useStoreBase.getState().setAccessToken(data.access_token);

  error.config.headers.Authorization = "Bearer " + data.access_token;
  return API(error.config);
});`,
          },
          bugLines: [4],
          explanation: 'Every failing request calls the refresh endpoint itself. With rotation, only the first call can succeed; the rest present an already-rotated cookie, trip reuse detection and kill the session. It also has no guard for the refresh call returning 401 itself, so a failed refresh can loop. The real interceptor uses an is-refreshing flag with a queue, skips retrying the refresh URL, and marks requests as retried.',
          fixedSource: `if (originalRequest.url?.includes("/auth/refresh")) { clearAuth(); return Promise.reject(error); }
if (isRefreshing) { return new Promise((resolve, reject) => failedQueue.push({ resolve, reject })); }
isRefreshing = true;`,
        },
        {
          id: 'iax-frontend-session-4',
          kind: 'mcq',
          bridge: 'Different angle: Where does each kind of state live?',
          interviewer: 'In AstriX, which state belongs in which store?',
          options: [
            { text: 'Everything in Zustand, including the task lists.', why: 'Server data in a client store means hand-written caching, invalidation and loading states.' },
            { text: 'The access token in localStorage and server data in cookies.', why: 'The token is deliberately not persisted, and cookies are not a data store for lists.' },
            { text: 'Server data (tasks, projects, members) in TanStack Query; the in-memory access token in Zustand; filters and dialog state in the URL.', why: 'Correct. Each store matches the lifetime and source of its data.' },
            { text: 'Everything in React context.', why: 'Context has no caching, deduplication or background refetch.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'iax-frontend-session-5',
          kind: 'open',
          bridge: 'Now be specific: The UI hides buttons the user cannot use. Is that your security?',
          interviewer: 'You hide delete buttons from members. Is that access control?',
          modelAnswer: `No. The UI hiding is usability: it stops people clicking things that would fail. The server is the authority, and every route checks the role. Anyone can call the API directly with a tool, so I assume the frontend is untrusted.\n\nI do have a case where the UI check and the server check diverged, which proves the point: the invite code is shown only to roles with the add-member permission in the UI, but the workspace endpoint returns it to any member, because I never moved that check server-side. The fix is to return the code only when the role has the permission, or to put it behind its own guarded endpoint.`,
          keyPoints: [
            'UI gating is UX; the server is the authority',
            'Real divergence: invite code hidden in the UI but returned by the API to any member',
            'Fix: return it only to roles with the permission, or a dedicated guarded endpoint',
          ],
          extra: "Frontend gating uses PermissionsGuard and a withPermission wrapper reading the role's permissions from the workspace response; the server remains the authority. Anyone can replay requests with curl.",
          pushbacks: [
            { challenge: "If the server already enforces everything, why bother hiding buttons?", answer: "For users: clicking a button that always fails is poor experience, and hiding it communicates what is possible. It is a courtesy layer, never a control, and I treat any mismatch between it and the server as the server being right." },
          ],
        },
      ],
      takeaway: 'Silent restore through the cookie, a single-flight interceptor because of single-use rotation, and a server that never trusts the UI.',
    },
    {
      id: 'iax-testing',
      title: 'Testing: strategy, real containers, and what coverage proves',
      level: 'core',
      setup: 'The resume lists unit and integration testing. A senior engineer asks what you test, how, and what the numbers do and do not prove.',
      steps: [
        {
          id: 'iax-testing-1',
          kind: 'open',
          interviewer: 'Walk me through your testing strategy for AstriX.',
          modelAnswer: `The backend has three layers. Unit tests are narrow: Zod schemas, small utilities, config loading, the error handler and logger redaction. Anything whose behaviour lives in Postgres or Redis, so the auth service, sessions, one-time tokens, permissions and queries, is tested as an integration test against real Postgres and Redis containers started by testcontainers. On top there are end-to-end tests that mount the real Express app and call it with supertest, plus a few contract tests and a k6 load script.\n\nI chose that after the MongoDB migration, because the old suite mocked every model and mocking an ORM mostly tests the mock.`,
          keyPoints: [
            'Unit narrow; integration on real Postgres 16 and Redis 7 containers; e2e through the real app with supertest',
            'Counts from a grep of it( and test( (about 201 unit, 102 integration, 51 e2e across 37 files), not from a coverage report',
            'Holes named first: no browser E2E, no frontend coverage gate',
            '[confirm: current test counts and whether they pass today before quoting any number]',
          ],
          extra: "If pushed: The biggest holes: no browser end-to-end tests and no coverage gate on the frontend. Run structure: vitest with a global setup that starts Postgres 16 and Redis 7 containers once, a reset between tests, and supertest against buildApp(). The figures here came from a grep of it( and test( calls, not a runner report.",
        },
        {
          id: 'iax-testing-2',
          kind: 'open',
          bridge: 'Let me test that: Why real containers instead of mocks or SQLite?',
          interviewer: 'Why testcontainers rather than mocks or an in-memory SQLite database?',
          modelAnswer: `Because the behaviour I care about lives in the database. Unique indexes, foreign keys with cascades, transactions, the 23505 error code, Redis Lua scripts and GETDEL, none of that exists in a mock, and SQLite differs from Postgres in types, enums and constraint behaviour. A mocked database would have passed with the three missing unique constraints, which is exactly the bug I had.\n\nThe cost is speed and setup: containers must start, so I share them across the run and reset data between tests, which keeps it deterministic. I can run it in CI because the runner has Docker.`,
          keyPoints: [
            'Constraints, cascades, Lua and GETDEL only exist in the real systems',
            'Mocks would have passed with the missing unique constraints',
            'Shared containers with per-test reset keep it fast and deterministic',
          ],
          extra: "Mocks verify that your code calls the library the way you expect, not that the database does what you expect. Constraint violations, transaction rollback, and Redis scripting have to be tested against the real engine. The trade-off is a Docker dependency in CI and slower start-up.",
          pushbacks: [
            { challenge: "Container tests are slow and flaky. Unit tests with mocks are the professional standard.", answer: "Mocks have a place for pure logic and I use them there. For code whose correctness is defined by Postgres or Redis behaviour, a mock tests my assumptions, and I learned that when the mocked suite stayed green with missing constraints. I keep containers shared and reset between tests to control speed." },
          ],
        },
        {
          id: 'iax-testing-3',
          kind: 'open',
          bridge: 'Next: Your pipeline has a coverage gate. What does it tell you?',
          interviewer: 'There is a coverage threshold in CI. What does a coverage percentage prove?',
          modelAnswer: `Very little by itself. It proves lines were executed, not that anything was asserted. The gate is ninety percent on statements, lines and functions, and eighty-five on branches, which stops coverage from silently falling, but I could get there with tests that assert nothing.\n\nWhat gives me confidence is different: tests that fail when the behaviour breaks. For the real quality signal I would look at mutation testing, or at least review tests by asking, if I deleted this line of production code, which test fails? I have not run mutation testing, and I have not recorded the actual achieved coverage number, so I do not quote one.`,
          keyPoints: [
            'Gate: 90 statements, 85 branches, 90 functions, 90 lines; a floor, not a proof',
            'Executed is not asserted; mutation testing is the stronger signal and is not done',
            'Do not quote an achieved percentage you have not measured: [confirm: current coverage report]',
          ],
          extra: "Coverage types: statements, branches, functions, lines. Branch coverage is stricter than line coverage. Mutation testing (for example Stryker) changes the code and checks tests fail. The coverage gate is configured in the backend vitest config; the numbers 90, 85, 90, 90 are thresholds, not achieved values.",
          pushbacks: [
            { challenge: "A 90 percent gate with weak assertions is theatre. Why keep it?", answer: "As a floor it still catches a drop, and it forces new code to be exercised. I agree it proves nothing about assertion quality, which is why I treat it as one signal and why my own review includes asking which test fails if I break the line." },
          ],
        },
        {
          id: 'iax-testing-4',
          kind: 'code-bug',
          bridge: 'Okay. Here is a test. Tell me what is wrong with it.',
          interviewer: 'This test passes and adds coverage. Which line shows it does not test what its name says?',
          code: {
            lang: 'typescript',
            caption: 'A test whose name promises more than it checks.',
            source: `it("revokes all sessions after a password reset", async () => {
  const user = await createUser();
  await createSession({ userId: user.id, refreshTokenHash: "h" });
  await createSession({ userId: user.id, refreshTokenHash: "h2" });

  const sessions = await listSessionsForUser(user.id);
  expect(sessions.length).toBeGreaterThan(0);
});`,
          },
          bugLines: [7],
          explanation: 'The final assertion says sessions still exist, the opposite of revoked, and the reset itself is never performed: no token is issued, no reset call is made, nothing logs in with the new password. Line coverage counts the setup as covered, which is why a coverage gate cannot catch it. A real test requests a reset, consumes the token, then asserts that the old sessions are gone and the old access token is rejected.',
          fixedSource: `await resetPasswordService(rawToken, "NewPassw0rd!");
expect(await listSessionsForUser(user.id)).toHaveLength(0);`,
        },
        {
          id: 'iax-testing-5',
          kind: 'open',
          bridge: 'Pushing on that: You have green tests. Tell me about a bug that passed all of them.',
          interviewer: 'Give me an example where tests were green and production was still broken.',
          modelAnswer: `Several, and they share a cause: my tests ran in one process on a single site against localhost. The cross-site refresh cookie works in every test and on localhost, because the app and API share a site there, and fails in the deployed topology. The rollback workflow is green when it runs, but it does not roll back. And the unique constraints were absent while every test of the happy path passed.`,
          keyPoints: [
            'Cookie topology, rollback workflow and missing constraints all passed or evaded tests',
            'Tests prove code against the test environment, not the deployed topology',
            'Missing: a deployed smoke test and a browser E2E for sign-in plus reload',
          ],
          extra: "If pushed: The lesson is that tests prove the code against the environment you wrote them in. For the rest I need smoke tests against the deployed system, a rehearsed rollback, and a browser test of the real sign-in and reload path, which I do not have yet. The class of failure: environment differences (topology, cookies, DNS, TLS), operational procedures (rollback, rotation) and constraints not asserted. Smoke tests against the deployed URL and a browser test for sign-in plus reload would cover the first.",
          pushbacks: [
            { challenge: "So your test suite did not catch your worst bugs. What is it worth?", answer: "It catches regressions in logic and database behaviour, which is most day-to-day change. It cannot see the deployed topology or procedures, and I have been explicit about that. The worth is real but bounded, and I fill the gap with smoke tests and rehearsals." },
          ],
        },
      ],
      takeaway: 'Real containers test what mocks cannot, coverage is a floor not a proof, and the bugs that matter hid in topology and process, not in unit logic.',
    },
    {
      id: 'iax-observability',
      title: 'Health checks, shutdown, logging and metrics',
      level: 'core',
      setup: 'An SRE-minded interviewer asks how you would know it is broken, how a deploy drains traffic, and whether your metrics are actually used.',
      steps: [
        {
          id: 'iax-observability-1',
          kind: 'open',
          interviewer: 'How do you know the service is healthy, and what does a deploy do to in-flight requests?',
          modelAnswer: `The health endpoint really round-trips Postgres and Redis in parallel and returns 503 if either fails, so the load balancer stops routing to a task that cannot do its job. On a deploy, ECS sends SIGTERM. The server stops accepting new connections, lets in-flight requests finish, closes the Postgres pool and Redis, and force-exits after ten seconds. The load balancer also has a deregistration delay, so it drains the target before the task is killed.\n\nLogs are structured JSON through pino to CloudWatch, with a request id and redacted credentials, and there is a Prometheus metrics endpoint protected by a token.`,
          keyPoints: [
            '/health pings Postgres and Redis and returns 503 degraded',
            'SIGTERM: stop accepting, drain, close pool and Redis, force-exit after 10 s',
            'JSON logs with request id and redaction; /metrics behind a bearer token',
          ],
          extra: "Shutdown sequence in index.ts: on SIGTERM close the HTTP server, wait for in-flight requests, close the pg pool and Redis, and force-exit after 10 seconds. The ALB deregistration delay is 30 seconds, so the 10 second force-exit is the binding limit.",
        },
        {
          id: 'iax-observability-2',
          kind: 'open',
          bridge: 'Say more: Is checking both databases in the health check a good idea?',
          interviewer: 'Is a deep health check that pings Postgres and Redis a good idea?',
          modelAnswer: `Both good and bad. It is honest: the signal reflects whether the task can do its job. The problem is coupling: a Postgres or Redis blip makes every task unhealthy at once, so the load balancer may have no healthy targets, and the container health check may start replacing tasks that are not themselves broken. A dependency blip becomes task churn.\n\nThe refinement is separate liveness and readiness. Liveness is the process answering and drives replacement. Readiness is dependencies reachable and only controls routing. I would also keep the endpoint cheap, since it skips the rate limiter.`,
          keyPoints: [
            'Honest signal, but couples every task to both stores',
            'Dependency blip leads to task churn',
            'Split liveness (replace) from readiness (route)',
            'Health route skips the limiter, so keep it cheap',
          ],
          extra: "Kubernetes terminology helps here even though this is ECS: liveness restarts, readiness routes. ECS has the container health check (wget --spider /health) and the ALB target group check; both hit the same deep endpoint, so both couple to the dependencies.",
          pushbacks: [
            { challenge: "If Redis is down, the API cannot serve anyway, so marking tasks unhealthy is accurate.", answer: "For requests that need Redis, yes. But replacing the tasks does not fix Redis, and it adds churn and cold starts on top. Readiness tells the balancer to stop routing without destroying the task, which is the right response." },
          ],
        },
        {
          id: 'iax-observability-3',
          kind: 'code-bug',
          bridge: 'Here is the metrics middleware. A week after shipping, the in-flight gauge never returns to zero.',
          interviewer: 'Which line makes http_requests_in_flight drift upward?',
          code: {
            lang: 'typescript',
            caption: 'Abridged from the HTTP metrics middleware in backend/src/app.ts.',
            source: `app.use((req, res, next) => {
  httpRequestsInFlight.inc();
  const endTimer = httpRequestDuration.startTimer({ method: req.method });

  res.on("finish", () => {
    httpRequestsInFlight.dec();
    const route = req.route ? req.baseUrl + req.route.path : req.path;
    endTimer({ route, status_code: res.statusCode });
  });

  next();
});`,
          },
          bugLines: [5, 7],
          explanation: 'Two defects. finish fires only when the response was handed off; if the client disconnects first, close fires but finish does not, so inc ran and dec never does. Use close. And line 7 falls back to the raw req.path, so every unmatched URL, including scanner traffic, becomes a new label value, which grows Prometheus memory without bound. Use a constant such as unmatched.',
          fixedSource: `res.on("close", () => {
  httpRequestsInFlight.dec();
  const route = req.route ? req.baseUrl + req.route.path : "unmatched";
  endTimer({ route, status_code: res.statusCode });
});`,
        },
        {
          id: 'iax-observability-4',
          kind: 'mcq',
          bridge: 'Different angle: What label values are safe?',
          interviewer: 'Which label design is safe for a Prometheus histogram?',
          options: [
            { text: 'The raw URL path including ids, so every request is traceable.', why: 'Every distinct id creates a new time series; cardinality explodes. Use the route template instead.' },
            { text: 'The user id.', why: 'Unbounded cardinality, and personal data in metrics.' },
            { text: 'The matched route template, the method and the status code, with a constant for unmatched routes.', why: 'Correct: a small, bounded set of values.' },
            { text: 'The full query string.', why: 'Unbounded and may contain sensitive values.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'iax-observability-5',
          kind: 'open',
          bridge: 'Now be specific: So who looks at those metrics? What alerts do you have?',
          interviewer: 'What dashboards and alerts do you have on those metrics?',
          modelAnswer: `None, and I would rather say that than imply otherwise. The service exposes metrics, request duration, errors, in-flight requests and Postgres pool gauges, but I have not deployed a scraper, a dashboard or alert rules, and there is no distributed tracing. So today I can read logs in CloudWatch and look at the ECS and load balancer metrics AWS gives me for free.\n\nWhat I would add first: a CloudWatch alarm on load balancer 5xx and on unhealthy host count, a scraper with dashboards for p95 latency per route, error rate and pool waiting count, and an alert on Redis connection errors. Then tracing with OpenTelemetry once there is more than one component to follow.`,
          keyPoints: [
            'Metrics are exposed; nothing scrapes them: no dashboards, alerts or tracing',
            'First alarms: ALB 5xx, unhealthy hosts, p95 per route, pool waiting count, Redis errors',
            'Do not claim OpenTelemetry or Grafana on AstriX; those belong to another project',
          ],
          extra: "Free signals in AWS: ALB HTTPCode_Target_5XX_Count, TargetResponseTime, UnHealthyHostCount; ECS CPU and memory utilisation; CloudWatch Logs Insights over the JSON logs. Prometheus and OpenTelemetry appear on the ChefPulse job, not here; do not blur them.",
          pushbacks: [
            { challenge: "Exposing metrics nobody reads is just clutter. Why did you add them?", answer: "They are instrumentation I could connect when needed and I used them to reason about the pool and latency. It is fair to call it unfinished observability: the missing piece is the scraper, dashboards and alerts, and I would not claim monitoring until those exist." },
          ],
        },
      ],
      takeaway: 'Exposed is not monitored: say that the metrics exist but nothing watches them, and split liveness from readiness.',
    },
    {
      id: 'iax-weakest',
      title: 'Scale, the weakest part, and what you would do differently',
      level: 'deep',
      setup: 'The closing questions of the loop. They test self-awareness more than technique: a ranked list of weaknesses, honest scale reasoning, and the lessons you actually learned.',
      steps: [
        {
          id: 'iax-weakest-1',
          kind: 'open',
          interviewer: 'What is the weakest part of AstriX? Rank your top three.',
          modelAnswer: `First the cookie model: the app and API are on different registrable domains but the refresh cookie is Lax, so I expect silent refresh to fail in the deployed environment even though it works locally. Second, Redis as a hard dependency of every request, with fail-closed limiters and a deep health check, so an outage is a full outage. Third, one environment that is production, so every production-only safety rail is dead code, and ECR tags are mutable.`,
          keyPoints: [
            '1: cross-site Lax refresh cookie; 2: Redis hard dependency; 3: one environment, mutable ECR tags',
            'Bounded fixes, all documented in PLAN.md',
            'Admit the rollback workflow is unrehearsed',
          ],
          extra: "If pushed: None needs a rewrite; they are bounded fixes, written down in my plan rather than hidden. I would add that I believe the rollback workflow does not switch images, and I have only read it, not run it. The ranked weak-spot list in the AstriX guide has 16 entries; the three here are the top ones by likelihood of an interviewer finding them. Keep PLAN.md as the evidence that you found them first.",
        },
        {
          id: 'iax-weakest-2',
          kind: 'open',
          bridge: 'Let me test that: What breaks first at a hundred times the load?',
          interviewer: 'At a hundred times the traffic, what breaks first and what is your evidence?',
          modelAnswer: `I expect the per-request fan-out before CPU. Every authenticated request does a Postgres user lookup and a Redis session read, and most handlers add two more Postgres queries to resolve the role. That is four or five round trips of overhead. Next, the Postgres connection ceiling: fifteen per task times four tasks. Then offset pagination and the leading-wildcard search degrade with table size, and the rate limiter is a Redis increment on every request.`,
          keyPoints: [
            'Fan-out per request: user query, session read, two role queries',
            'Connection ceiling, offset pagination, ILIKE, limiter on every request',
            'k6 results were noise; no capacity claim',
            'Plan: cache role and user lookups, single role query, pooler, keyset pagination, trigram index',
          ],
          extra: "If pushed: My evidence is thin. I have a k6 suite, but its README records results that flipped between seconds and tens of milliseconds with no code change, so a single-machine run is noise. I have a method and a tool, not a capacity number. The first step would be a production-like staging, then reading pool waiting counts and per-route histograms before changing anything. Per-request overhead: user lookup (authenticate), session HGETALL, then getMemberRoleInWorkspace which runs two queries (workspace existence, membership join with role). The pool gauges and request histograms exist in /metrics to measure it.",
          pushbacks: [
            { challenge: "You are guessing about bottlenecks without data. Why trust that order?", answer: "It is a hypothesis from reading the request path, not a measurement, and I labelled it that way. The method is the point: instrument, load test against something production-like, and change only what the numbers implicate." },
          ],
          code: { lang: "typescript", caption: "backend/src/services/member.service.ts:9-21 (trimmed)", source: "const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId));\nif (!workspace) throw new NotFoundException(\"Workspace not found\");\n\nconst [member] = await db\n  .select({ roleName: roles.name })\n  .from(workspaceMembers)\n  .innerJoin(roles, eq(workspaceMembers.roleId, roles.id))\n  .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)));" },
        },
        {
          id: 'iax-weakest-3',
          kind: 'mcq',
          bridge: 'Next: Which statement is accurate about horizontal scaling?',
          interviewer: 'Can the API scale horizontally as it is?',
          options: [
            { text: 'Yes for the API: sessions and rate-limit counters are in Redis, so tasks are stateless. The limits are the database connection ceiling and Redis as a shared dependency.', why: 'Correct. A future WebSocket layer would need a Redis adapter.' },
            { text: 'No, because sessions are held in process memory.', why: 'Sessions are in Redis, not in process memory.' },
            { text: 'Yes without limits, because Fargate scales automatically.', why: 'Autoscaling adds tasks but each adds up to 15 database connections.' },
            { text: 'No, because the ALB cannot balance across zones.', why: 'The ALB spans two zones.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'iax-weakest-4',
          kind: 'open',
          bridge: 'Okay. If you started again, what would you do differently?',
          interviewer: 'If you started again, what would you change?',
          modelAnswer: `Five things. Decide the domain topology first: app and api subdomains under one registrable domain with a real certificate, so cookies, CORS and OAuth behave. Start on Postgres; the migration taught me a lot but cost weeks. Put permission enforcement in route-level middleware with a test that every route declares one. Move side effects like email behind a queue early. And build the second environment before adding features, because a staging is far cheaper than wondering whether a change is safe.\n\nWhat I would keep: the layered structure with plain-function services, real-container tests, fail-fast config, OIDC in CI, and scan before latest.`,
          keyPoints: [
            'Domain topology first; start on Postgres; route-level permission middleware; queue email; second environment early',
            'Keep: plain-function services, testcontainers, fail-fast config, OIDC, scan-before-latest',
          ],
          extra: "Route-level permission middleware plus a route enumeration test removes the convention risk; a shared types package or generated client keeps the permission map and response shapes consistent between server and client.",
          pushbacks: [
            { challenge: "Starting on Postgres would have taught you less. Isn't the migration the valuable part?", answer: "It taught me a lot, and I would not trade the lesson, but I would not choose the cost again for a product. As a learning project it paid off; as an engineering decision, matching the store to the access pattern up front is cheaper." },
          ],
        },
        {
          id: 'iax-weakest-5',
          kind: 'open',
          bridge: 'Pushing on that: You have a week. What do you fix first, and what is your first move?',
          interviewer: 'You have a week. In what order do you close the gaps?',
          modelAnswer: `First verify rather than fix: load the deployed app, sign in, reload and watch whether refresh carries the cookie, because the cookie ranking is an expectation until I do. Then rehearse the rollback workflow, since a rollback that does not roll back is worst discovered in an incident.`,
          keyPoints: [
            'Verify the cookie before fixing it; rehearse the rollback',
            'Small fixes: 23505 on register, hash before BEGIN, jti, ADD_MEMBER and invite code, TTL from config',
            'Docs and dead config; plan the bigger items',
          ],
          extra: "If pushed: Then the cheap, high-value code fixes: catch the unique violation on register, hash before opening the transaction, add the jti to refresh tokens, enforce the add-member permission and stop returning the invite code to plain members, and derive session TTL and cookie max age from config. Last, dead config and docs, like the old Mongo wording and the unused callback variable. The domain, a second environment and managed Redis are bigger, so I would plan them rather than squeeze them into the week. Week plan in order: verify cookie (10 min), rehearse rollback, jti fix with a failing test first, catch 23505 on register, hash before BEGIN, ADD_MEMBER and invite code, derive TTLs from config, delete dead config and Mongo wording.",
          pushbacks: [
            { challenge: "A week is long. What would you cut if you only had a day?", answer: "Verify the cookie behaviour and run the rollback rehearsal, because they are the two risks I only have predictions about. Everything else is known and bounded, and can wait." },
          ],
        },
      ],
      takeaway: 'A ranked list with evidence and a first move for each is stronger than claiming no weaknesses. Verify what you only expect before you repair it.',
    },
    {
      id: 'iax-ai-trailers',
      title: 'Did AI write this? The Claude co-author trailers in git log',
      level: 'core',
      setup: 'An interviewer runs git log on the repository and sees Co-Authored-By trailers naming Claude on your migration, constraint-repair, logging and deploy-gate commits. The question is blunt. Your answer has to be calm, specific and true.',
      steps: [
        {
          id: 'iax-ai-trailers-1',
          kind: 'open',
          interviewer: 'I ran git log and there are Claude co-author trailers on your migration commit and on the commit that repaired the unique constraints. Did an AI write this project?',
          modelAnswer: `An AI assistant helped write parts of it, and the trailers are accurate. The Mongo to Postgres port and the later hardening commits were AI-assisted. What I did is decide the design: Postgres plus Redis, the access and refresh token scheme, sessions in Redis, and the phased migration plan. I reviewed the output, and I verified it with integration tests against real Postgres and Redis.\n\nMy review missed three unique constraints in the port. I found that later, and the repair is migration 0003. So I use it as a fast drafter and I own the checking, and the checking is where I went wrong once.`,
          keyPoints: [
            'Say the trailers are accurate; do not argue',
            'Separate design (yours), drafting (assisted), review and verification (yours)',
            'Use the real miss as proof of your role: three constraints missed, repaired in migration 0003',
            '[confirm: exactly which files and decisions you wrote yourself, and say those; the commits with trailers include 3e75712, 57d744a, ff3611f, 17f29d2, d07170d and 395290c]',
          ],
          extra: "Facts from git log: the migration commit message itself notes it was co-authored with an AI assistant, and later hardening commits carry Co-Authored-By trailers naming Claude models. The repo has 450 commits, all authored under your account. Do not say you wrote the port by hand and do not say you reviewed it in some special way you cannot show; what you can show is the tests and the CI drift check.",
          pushbacks: [
            { challenge: "So the repository is not evidence of what you can do. Why should I count it?", answer: "It is evidence of what I can specify, review and operate, not of what I can type unaided, and I will not claim otherwise. The parts I can show on a whiteboard without help are the design decisions and the failure modes: why rotation needs an atomic swap, why sessions are revocable, what the three missing constraints cost. I am happy to be tested on any of them." },
          ],
        },
        {
          id: 'iax-ai-trailers-2',
          kind: 'open',
          bridge: 'Okay. Then pick something and prove you understand it without the tool.',
          interviewer: 'Pick one piece of the code and rebuild the idea on the whiteboard, no assistant.',
          modelAnswer: `Refresh rotation. I store a SHA-256 hash of the current refresh token on the session in Redis. When a refresh arrives I hash the presented token, compare it to the stored hash, and if they match I write the hash of the new token, all in one Lua script so two requests cannot both pass. A mismatch with a valid signature means that token was already used, so I delete the session. I would have to look up the exact eval call in ioredis, but the design is mine.`,
          keyPoints: [
            'Choose a piece you can explain cold: rotation, tenant scoping, the migration ordering',
            'Say what you would look up, not what you do not know',
            'The Lua script is session.service.ts COMPARE_AND_ROTATE',
          ],
        },
        {
          id: 'iax-ai-trailers-3',
          kind: 'open',
          bridge: 'Harder: your own logs show AI-written code leaking credentials into CloudWatch. That is a review failure.',
          interviewer: 'The same assistant output sent Authorization headers to your logs and lost your constraints. Why trust your review process now?',
          modelAnswer: `You are right that those were review failures and they were mine. What changed is that I stopped relying on reading. The logger now has a test that logs a request-shaped object and asserts the secrets are redacted. A CI step fails if the schema and migrations drift. The deploy workflow gates on tests and an image scan. I would not claim the process is airtight; I claim the two failures you named are now caught by checks, and I treat generated code as untrusted until a test says otherwise.`,
          keyPoints: [
            'Concede: both were review failures; do not blame the tool',
            'Name concrete controls: redaction test, drizzle-kit drift check, gated deploys',
            'Do not claim the process is airtight',
          ],
          pushbacks: [
            { challenge: "A test you wrote after the incident proves nothing about the next incident.", answer: "Correct, it only closes that class. The next one will be something I did not think to test. What I can promise is the habit: write the failing test or the check first for anything touching auth, input parsing or secrets, and run the security review on those changes. I will not claim that makes me immune." },
          ],
        },
        {
          id: 'iax-ai-trailers-4',
          kind: 'open',
          bridge: 'Last, one line.',
          interviewer: 'What does a Co-Authored-By trailer actually do in git?',
          modelAnswer: `It is just a line at the end of the commit message in the form Co-Authored-By, a name and an email. Git ignores it. GitHub reads it to show additional authors on the commit. It is not a signature and it proves nothing about who wrote which lines, so it is only as honest as whoever adds it.`,
          keyPoints: [
            'A commit message trailer; git itself does nothing with it',
            'GitHub uses it to display extra authors',
            'Not a signature, so it is a convention, not proof',
          ],
        },
      ],
      takeaway: 'Confirm the trailers, split design from drafting from verification, and show the concrete checks that replaced trust in your own reading.',
    },
    {
      id: 'iax-hosting',
      title: 'Where do Postgres and Redis actually run?',
      level: 'warmup',
      setup: 'A quick factual question from an infra engineer who noticed there is no RDS or ElastiCache in your Terraform.',
      steps: [
        {
          id: 'iax-hosting-1',
          kind: 'open',
          interviewer: 'I do not see RDS or ElastiCache in your Terraform. Where are Postgres and Redis?',
          modelAnswer: `They are external managed services, not AWS resources in my Terraform. The setup guide in the repo uses a Neon pooled Postgres connection, and the Redis URL is a second managed connection string. Both URLs sit in SSM Parameter Store as secure strings and the task reaches them over the internet through the NAT gateway. Locally the same two run in Docker Compose. Moving to RDS and ElastiCache is the roadmap next step, and I would say external services rather than imply AWS-hosted ones.`,
          keyPoints: [
            'Postgres: Neon, per docs/infra/aws-setup-guide.md',
            'Redis provider: not named in the repo. [confirm: which provider hosts the Redis you deployed; the roadmap mentions Upstash or ElastiCache as options]',
            'URLs in SSM SecureString; reached through the NAT; never say RDS',
          ],
          extra: "Neon is serverless Postgres and can suspend idle compute, so the first request after a pause is slower. The setup guide records that the connection string was first set to a local Docker value that an ECS task could never reach, and was replaced by a routable Neon pooled URL after testing both. The security-group comments still mention MongoDB Atlas, a leftover.",
          pushbacks: [
            { challenge: "Your database is on the public internet and your tasks reach it over a NAT. That is a security smell.", answer: "It is a weaker position than a private RDS instance, yes. Traffic is TLS and the credentials are in SSM, but the database endpoint is internet-reachable and the egress from my tasks is open. The improvement is a database in the VPC with security-group-only access, or at least an IP allow-list and a restricted egress, and I would do that before real users." },
          ],
        },
        {
          id: 'iax-hosting-2',
          kind: 'mcq',
          bridge: 'What does that do to your latency and failure modes?',
          interviewer: 'Which consequence follows from the database being external and pooled?',
          options: [
            { text: 'Nothing: network distance does not matter inside AWS.', why: 'The database is outside your VPC and outside your Terraform; every query crosses the internet via the NAT.' },
            { text: 'The single NAT gateway becomes a dependency for every database and Redis call, and connection limits belong to the provider plan.', why: 'Correct: losing the NAT, or exceeding the plan connection cap, hurts the database path directly.' },
            { text: 'Terraform will manage the database credentials rotation.', why: 'Terraform creates the parameters with a placeholder; the real values are set out of band.' },
            { text: 'ECS can no longer run more than one task.', why: 'Scaling is unaffected; each task just opens its own pool.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'iax-hosting-3',
          kind: 'open',
          bridge: 'And the cost of that choice?',
          interviewer: 'Why external services rather than RDS and ElastiCache?',
          modelAnswer: `Cost and speed for a single-person project. A pooled serverless Postgres and a small managed Redis are cheaper than an always-on RDS instance and an ElastiCache node, and I could stand them up without more Terraform. The price is that the network path, the TLS posture and the failover are the provider's, not mine, and I am not in the same VPC. For real users I would move to RDS, or keep Neon with proper allow-listing, and use a replicated Redis.`,
          keyPoints: [
            'Reason: cost and speed',
            'Trade-off: network path and failover are the provider\'s',
            'Next step per roadmap: RDS and ElastiCache, or Upstash for cheap serverless Redis',
          ],
        },
      ],
      takeaway: 'External managed Postgres (Neon) and Redis, URLs in SSM, reached through the NAT. Say so plainly and name the weaker network position.',
    },
    {
      id: 'iax-solo',
      title: 'Was this a team project, and what was your part?',
      level: 'warmup',
      setup: 'A recruiter-style question that checks scope. Short, and it must match the git history.',
      steps: [
        {
          id: 'iax-solo-1',
          kind: 'open',
          interviewer: 'Was AstriX a team project or course work? What was your part?',
          modelAnswer: `It is a solo project. All 450 commits are under my account and the CODEOWNERS file lists one owner. I did the schema, the API, the auth design, the React app, the Terraform and the pipelines, with an AI assistant helping draft some of it, which the commit trailers show. The limitation of solo work is that nobody else reviewed it, which is a real bus-factor and review-quality gap, and I would require a second approver on infra and workflows in a team.`,
          keyPoints: [
            'Facts: one author in git log; one CODEOWNERS owner; AI-assisted commits carry trailers',
            '[confirm: whether it was assigned in a course, an internship or pure self-study; say which, and the real reason you built it]',
            'Volunteer the review gap',
          ],
          pushbacks: [
            { challenge: "Nobody reviewed your code and an AI wrote parts of it. That is a project with no outside checks at all.", answer: "Mostly yes, and that is the honest limit. The outside checks are automated ones: tests against real databases, a coverage gate, an image scan, a schema drift check, and a dependency audit that took production vulnerabilities from 18 to 0 on the client. A human reviewer is what I do not have, and I would not present the project as peer-reviewed." },
          ],
        },
        {
          id: 'iax-solo-2',
          kind: 'open',
          bridge: 'So what would a second engineer have caught?',
          interviewer: 'Give me one thing a second reviewer would probably have caught in your code.',
          modelAnswer: `The permission check being a convention in each controller. A reviewer would ask what happens when someone forgets the guard, and I would have moved it to route-level middleware with a test that every route declares a permission. They would also likely have caught the invite code being returned to every member through the workspace endpoint.`,
          keyPoints: [
            'Pick real flaws from the guide: per-controller guard convention, invite code visible to members',
            'Do not pick a flaw you have already fixed',
          ],
        },
        {
          id: 'iax-solo-3',
          kind: 'open',
          bridge: 'One more simple one.',
          interviewer: 'How long did it take you, and what would you cut to ship in half the time?',
          modelAnswer: `I cannot give you a reliable number of hours. The repository history was reset and replayed in September 2026, so the commit dates are not a measure. What I can say is that the migration alone cost weeks, and starting on Postgres would be the first thing I cut. After that I would defer the Google sign-in and the session management screens, and ship email and password, tasks and roles first.`,
          keyPoints: [
            '[confirm: your real timeline; do not use the replayed commit dates as your timeline]',
            'Cut list: start on Postgres, defer OAuth and device management',
          ],
        },
      ],
      takeaway: 'Solo, one author in git log, AI-assisted where the trailers say so, no human reviewer. Say it before they ask.',
    },
    {
      id: 'iax-behavioural',
      title: 'Behavioural: the hardest problem and a time you were told you were wrong',
      level: 'core',
      setup: 'A hiring manager asks the standard behavioural pair. The sources have no team conflict, so the honest stories are a technical struggle and a critical review of your own work.',
      steps: [
        {
          id: 'iax-behavioural-1',
          kind: 'open',
          interviewer: 'Tell me about the hardest technical problem you solved on this project.',
          modelAnswer: `Making sessions revocable without a database lookup mess. I wanted short-lived JWTs but also instant log out everywhere and detection of a stolen refresh token. So the JWT carries a session id, the session is a Redis hash, and the refresh token is rotated on every use. The hard part was atomicity: two refreshes with the same token must not both win, so I did the compare and swap inside one Lua script. Then I found my own app could trip it, with parallel requests and two tabs, so the client refresh is single-flight, and the two-tab case I left as a known gap.`,
          keyPoints: [
            'Situation, decision, obstacle, result: sessions, rotation, Lua, single-flight',
            'Name the unfinished part: two tabs',
            'Code: session.service.ts COMPARE_AND_ROTATE; client axios-client.ts',
          ],
        },
        {
          id: 'iax-behavioural-2',
          kind: 'open',
          bridge: 'Tell me about a time someone told you your work was wrong.',
          interviewer: 'Describe a time a review told you your work was not as good as you thought.',
          modelAnswer: `PLAN.md records independent audits of the backend, client, infra and workflows. After I had finished a fix pass, a re-audit found eight new high-severity items I had missed, plus three critical infrastructure problems that were still open: a self-signed load balancer certificate, a private key in git history, and one environment that is production. I did not argue. I ranked them, fixed the code ones first, like the tokens in the logs and the missing boot guard, and left the infrastructure ones listed as open because they need a domain.`,
          keyPoints: [
            'Facts from PLAN.md (status 2026-09-10): re-audit, 8 new High findings, three Criticals open',
            '[confirm: who ran the audits and how you responded in the moment; keep that part true]',
            'Lesson: a clean pass is not proof; independent review finds what you cannot',
          ],
          pushbacks: [
            { challenge: "Three critical issues still open and you are describing it as a success story.", answer: "It is not a success story on those three. The certificate and environment items need a domain I have not bought, and the key in history needs rotation that I have not done. The part I will defend is that they are written down with owners and ordering. The part I will not defend is that they are still open." },
          ],
        },
        {
          id: 'iax-behavioural-3',
          kind: 'open',
          bridge: 'What did it cost you personally, and what do you do differently?',
          interviewer: 'What is one habit you changed because of it?',
          modelAnswer: `I stopped treating a green test run as a finished review. Now for anything that touches auth, input handling or secrets I write the failing test first, I look at what the logs and responses actually contain, and I check constraints and configuration, not just code. The three lost constraints and the credentials in the logs both passed every test I had at the time.`,
          keyPoints: [
            'Concrete habit, tied to two real incidents',
            'Both incidents passed existing tests',
          ],
        },
      ],
      takeaway: 'Use the real stories: atomic rotation as the hard problem, and the audit that found what you missed as the critical review.',
    },
    {
      id: 'iax-indexing',
      title: 'Postgres indexes and EXPLAIN on the real task list query',
      level: 'deep',
      setup: 'A database-minded interviewer starts with a one-line question about indexes and then asks you to reason about the actual task list query.',
      steps: [
        {
          id: 'iax-indexing-1',
          kind: 'open',
          interviewer: 'What does an index do, and what does it cost?',
          modelAnswer: `A B-tree index keeps a sorted copy of a column or columns with pointers to rows, so Postgres can find or order rows without scanning the whole table. The cost is storage and slower writes, because every insert and update has to maintain each index, and an unused index is pure cost. A composite index is useful in its leading columns: one on workspace id and created at serves queries filtering by workspace and ordering by date, but not queries that filter by created at alone.`,
          keyPoints: [
            'Sorted structure with row pointers; costs storage and write time',
            'Composite indexes work left to right',
          ],
        },
        {
          id: 'iax-indexing-2',
          kind: 'open',
          bridge: 'Now your actual query.',
          interviewer: 'The task list filters by workspace and orders by newest first with a limit. Which of your indexes serves it, and how would you check?',
          modelAnswer: `The composite index on workspace id and created at, tasks_workspace_created_at_idx. The query filters on workspace id and orders by created at descending with a limit, so Postgres can walk the index from the newest entry and stop after the page size. To check, I would run EXPLAIN ANALYZE on the real query on realistic data and look for an index scan on that index with no separate sort node. When status or project filters are added, the other composites take over.`,
          keyPoints: [
            'Index: tasks_workspace_created_at_idx on (workspace_id, created_at)',
            'Look for Index Scan, no Sort node, rows and timing in EXPLAIN ANALYZE',
            '[confirm: whether you have actually run EXPLAIN ANALYZE on this query; if not, say that you expect it]',
          ],
          code: { lang: 'typescript', caption: 'backend/src/services/task.service.ts:173-205 (trimmed)', source: `.from(tasks)
.leftJoin(users, eq(tasks.assignedTo, users.id))
.leftJoin(projects, eq(tasks.projectId, projects.id))
.where(and(...conditions))
.orderBy(desc(tasks.createdAt))
.limit(pageSize)
.offset(skip);

// second query, same conditions
const [{ count }] = await db
  .select({ count: sql<number>\`count(*)::int\` })
  .from(tasks)
  .where(and(...conditions));` },
          extra: "The count query repeats the filter and must count every matching row, so on a big workspace it is the expensive half, while the page query stops early. The keyword filter is ILIKE with a leading percent sign, which cannot use a B-tree index; a pg_trgm GIN index can. Whether the planner uses the index also depends on table statistics, which ANALYZE refreshes.",
          pushbacks: [
            { challenge: "You say it uses that index. You have not looked at a plan, have you?", answer: "I have reasoned from the query shape and the index definition, not from a plan, so I label it expected. The way to settle it is EXPLAIN ANALYZE on a table with realistic row counts, because on a tiny table the planner may well choose a sequential scan regardless. I will not claim the index is used until I have read that output." },
          ],
        },
        {
          id: 'iax-indexing-3',
          kind: 'mcq',
          bridge: 'A curveball on the search box.',
          interviewer: 'A user types a keyword in the task search. Which statement about your implementation is correct?',
          options: [
            { text: 'It uses a full-text index, so it scales well.', why: 'No full-text or trigram index exists; the filter is ILIKE with wildcards.' },
            { text: 'It uses ILIKE with a leading wildcard on title, which cannot use the B-tree, so it scans the matching workspace rows; percent and underscore in the keyword are not escaped.', why: 'Correct. A trigram GIN index and escaping the keyword are the fixes.' },
            { text: 'It uses a regular expression, which is safe in Postgres.', why: 'The code deliberately uses ILIKE instead of a regex.' },
            { text: 'It searches only Redis.', why: 'Search is a Postgres query; Redis is not involved.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'iax-indexing-4',
          kind: 'open',
          bridge: 'Last: is a bigger index always better?',
          interviewer: 'Should I add an index for every column I filter on?',
          modelAnswer: `No. Every index slows writes and takes space, and the planner may ignore a low-selectivity one, like a status column with five values, unless it is combined with a selective leading column. I add an index for a measured query path, check it is used with EXPLAIN, and look at the usage statistics later to drop the ones nothing uses.`,
          keyPoints: [
            'Write and space cost; selectivity matters',
            'Measure with EXPLAIN and pg_stat_user_indexes',
          ],
        },
      ],
      takeaway: 'Name the index that serves the query, say you expect it until you read a plan, and know ILIKE with a leading wildcard is the weak part.',
    },
    {
      id: 'iax-cors',
      title: 'CORS, credentials and why the browser blocks you',
      level: 'core',
      setup: 'A frontend-minded interviewer starts with the definition and works toward your actual configuration.',
      steps: [
        {
          id: 'iax-cors-1',
          kind: 'open',
          interviewer: 'What is CORS, and does it protect your API?',
          modelAnswer: `CORS is a browser rule that decides whether a page from one origin may read a response from another. The server opts in with headers like Access-Control-Allow-Origin. It protects users from a malicious page reading their data from my API with their credentials. It does not protect my API from anyone: curl, a script or another server ignores it. So it is not authentication or authorisation, and I still check the token and the role on every request.`,
          keyPoints: [
            'Browser-enforced read restriction, opt-in by the server',
            'Not a server-side security control',
            'Origin means scheme, host and port',
          ],
        },
        {
          id: 'iax-cors-2',
          kind: 'open',
          bridge: 'Show me your configuration.',
          interviewer: 'Walk me through how your API is configured for CORS and why.',
          modelAnswer: `The cors middleware takes an allow-list of origins from the FRONTEND_ORIGIN setting, which can be a comma-separated list, with credentials enabled, the methods I use, and only the Content-Type and Authorization headers allowed. Credentials has to be true because the refresh cookie must be sent cross-origin, and with credentials the origin cannot be a wildcard, so it is an explicit list. Because my API and app are on different origins, the browser also sends a preflight OPTIONS request before requests that carry an Authorization header.`,
          keyPoints: [
            'Origin allow-list from FRONTEND_ORIGIN, credentials true, methods and two headers allowed',
            'Wildcard origin is not allowed with credentials',
            'Preflight happens because of the Authorization header and cross-origin setup',
          ],
          code: { lang: 'typescript', caption: 'backend/src/app.ts:116-127', source: `const allowedOrigins = config.FRONTEND_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true, // CRITICAL: Allows cookies to be sent cross-origin
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);` },
          extra: "The browser sends a preflight for non-simple requests; the Authorization header makes a request non-simple. Preflight responses can be cached with Access-Control-Max-Age, which this config does not set, so each distinct preflight repeats. The client must also set withCredentials for the cookie, which the refresh call does. The Google OAuth redirect uses FRONTEND_ORIGIN as a single string, so a multi-origin value would break that redirect.",
          pushbacks: [
            { challenge: "If CORS lets only your frontend call you, why do you still need the CSRF thinking you described?", answer: "Because CORS stops other origins reading responses, not sending requests. A cross-site form post can still send the cookie if the cookie rules allow it. My protection is the SameSite Lax setting on the refresh cookie and the bearer header on everything else, and CORS is only the read-side control on top." },
          ],
        },
        {
          id: 'iax-cors-3',
          kind: 'oneword',
          bridge: 'Quick vocabulary check.',
          interviewer: 'Which HTTP method does the browser send as the preflight request?',
          accepted: ['options'],
          explanation: 'The browser sends an OPTIONS request first, with Origin and the Access-Control-Request-Method and headers, and only sends the real request if the response allows it. That is why OPTIONS is in the allowed methods list.',
        },
      ],
      takeaway: 'CORS is a browser read control, not security of the API. Allow-list with credentials, preflight because of Authorization, and CSRF is a separate question.',
    },
    {
      id: 'iax-client-state',
      title: 'Zustand versus TanStack Query: what state lives where',
      level: 'deep',
      setup: 'A React lead asks why you use two state libraries and probes the real configuration, including a bug you can find in the provider.',
      steps: [
        {
          id: 'iax-client-state-1',
          kind: 'open',
          interviewer: 'You use both Zustand and TanStack Query. Why not one of them?',
          modelAnswer: `They hold different kinds of state. TanStack Query holds server state: tasks, projects, members, the workspace. It caches, deduplicates requests, refetches and tracks loading and error. Zustand holds the small client-only piece, the in-memory access token and the auth-checking flags, which must not be persisted or cached. Putting server data in Zustand would mean writing caching and invalidation by hand, and putting the token in the query cache would blur what is cached and for how long. Filters and pagination live in the URL.`,
          keyPoints: [
            'Server state versus client state',
            'Zustand: access token, auth flags, in memory only',
            'URL for filters and page',
          ],
        },
        {
          id: 'iax-client-state-2',
          kind: 'code-bug',
          bridge: 'Here is the provider. Something is off.',
          interviewer: 'Users report that cached data vanishes after some UI updates. Which line is the cause?',
          code: {
            lang: 'tsx',
            caption: 'client/src/context/query-provider.tsx (trimmed)',
            source: `export default function QueryProvider({ children }: Props) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}`,
          },
          bugLines: [2],
          explanation: 'The QueryClient is created inside the component body, so every re-render of the provider makes a new client with an empty cache. It should be created once, at module level or with useState. In practice the provider rarely re-renders, so the bug may stay invisible until a parent updates.',
          fixedSource: `const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});

export default function QueryProvider({ children }: Props) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}`,
        },
        {
          id: 'iax-client-state-3',
          kind: 'open',
          bridge: 'And the staleTime on your project list is infinite.',
          interviewer: 'Your project query sets staleTime to Infinity. What does that mean and what can go wrong?',
          modelAnswer: `Infinity means the cached result is never considered stale, so the app never refetches it on mount or focus; it changes only when I invalidate it or the cache entry is garbage collected. It is fine only if every mutation that changes projects invalidates the right query key. If one forgets, the sidebar shows stale data, and a newly created project may not appear. The safer default is a short staleTime, such as 30 seconds, with explicit invalidation after writes.`,
          keyPoints: [
            'Never stale until invalidated; depends on complete invalidation after mutations',
            'Query key: allProjects, workspaceId, page, size',
            'Safer: short staleTime plus invalidation',
          ],
          pushbacks: [
            { challenge: "So you know of a stale-data risk and shipped it anyway.", answer: "I shipped a cache policy that relies on every writer invalidating the right keys, and I have not audited all of them, so the risk is real. The fix is cheap: a default staleTime of tens of seconds, and a test that creating, editing and deleting a project updates the list. I would not claim it is safe until that test exists." },
          ],
        },
        {
          id: 'iax-client-state-4',
          kind: 'open',
          bridge: 'Last, a one-line check.',
          interviewer: 'What is the difference between isLoading and isFetching in TanStack Query?',
          modelAnswer: `isLoading is true only on the first load, when the query is fetching and has no data yet. isFetching is true whenever a request is in flight, including a background refetch while old data is still on screen. So isLoading drives the skeleton, and isFetching drives a small refresh indicator.`,
          keyPoints: [
            'isLoading: first fetch without data; isFetching: any in-flight request',
            'v5 naming: isLoading is isPending and isFetching combined',
          ],
        },
      ],
      takeaway: 'Server state in TanStack Query, the token in Zustand, filters in the URL. Know the QueryClient-in-render bug and the cost of staleTime Infinity.',
    },
  ],
}
