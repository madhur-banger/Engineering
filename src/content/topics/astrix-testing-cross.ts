import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'astrix-testing-cross',
  number: 56,
  title: 'AstriX 8: Testing and cross-layer questions',
  tier: 'Projects',
  emoji: '🧪',
  blurb: 'The real test suite, plus system-design, security, reliability and behavioural questions across layers.',
  chains: [
    // ───────────────────────── Part A: the real test suite ─────────────────────────
    {
      id: 'ax-test-strategy',
      title: 'Walk me through your testing strategy',
      level: 'core',
      setup:
        "You're in a final-round loop for a backend role. The interviewer has opened the AstriX repo and wants to know how you decided what to test at which layer, not just how many tests exist.",
      steps: [
        {
          id: 'ax-test-strategy-1',
          kind: 'open',
          interviewer:
            "I see a tests folder with unit, integration and e2e. Walk me through your strategy for this backend. Is it a pyramid?",
          modelAnswer:
            "It's a pyramid for pure logic and closer to a trophy for anything stateful. The backend has 37 test files. My grep of it( and test( gives about 201 unit, 102 integration and 51 e2e cases. The units are deliberately narrow: zod schemas, small utilities, config loading, error-handler branches and logger redaction.\n\nAnything whose behaviour lives in Postgres or Redis, so the auth service, sessions, single-use tokens, RBAC and queries, is tested one level up against real Postgres 16 and Redis 7 containers. The e2e layer mounts the real Express app through buildApp and supertest. On top there are six contract tests and a k6 suite.\n\nI chose that after the Mongo to Postgres migration, because the old suite mocked every model and mocking an ORM mostly tests the mock. The biggest hole is that I have no browser end-to-end test and no frontend coverage gate.\n\nIf pushed: I haven't measured the achieved coverage percentage or the run time, so I won't quote either.",
          keyPoints: [
            'Counts are from a grep of it( and test( (201 / 102 / 51 across 37 files), not a coverage report',
            'Pure logic is unit-tested with many cases; stateful behaviour goes against real Postgres and Redis',
            'Reason for the shape: the Mongo-era suite mocked models and hid lost constraints',
            'Names the gaps first: no browser E2E, no frontend coverage gate',
            '[confirm: whether you have since measured coverage or wall-clock time; if yes, quote it with the date]',
          ],
          code: {
            lang: 'text',
            source: `backend/tests/
  unit/         20 files  ~201 cases  config, middlewares, providers, utils, validation
  integration/  10 files  ~102 cases  7 service + 3 Redis files, real Postgres 16 + Redis 7
  e2e/           7 files   ~51 cases  buildApp() + supertest (includes 6 contract cases)
  setup/                              global-setup, reset-between-tests, fixtures, e2eAuth

client/src/**/__tests__   22 files  ~70 cases  jsdom, React Testing Library, mocked API modules
backend/loadtest/                              k6 scenarios`,
            caption: 'Inventory as the source guide counts it. Case counts are grep counts, which I re-ran and matched (201 / 102 / 51).',
          },
        },
        {
          id: 'ax-test-strategy-2',
          kind: 'mcq',
          bridge: "Fair. Let's test the logic of that split with one concrete behaviour.",
          interviewer:
            'Refresh tokens are single use. Two requests arrive at the same time carrying the same refresh token, and exactly one must win. At which layer do you prove that?',
          options: [
            {
              text: 'An integration test against a real Redis container, firing both calls with Promise.all',
              why: 'Correct. The guarantee comes from Redis running the Lua script as one step, so you need the real server. Both calls present the same hash and the sorted outcomes must be rotated and reused.',
            },
            {
              text: 'A unit test with ioredis mocked to return canned values',
              why: 'A mock returns whatever you program, so a racy read-then-write implementation passes. Atomicity is a property of the real server, which a mock cannot show.',
            },
            {
              text: 'A browser end-to-end test that opens two tabs',
              why: 'It would be realistic but slow and hard to make deterministic. It is a good extra, not the place to pin the atomicity of one Redis script.',
            },
            {
              text: 'A snapshot test of the Lua script text',
              why: 'A snapshot only notices that the script text changed. It says nothing about whether the behaviour is atomic.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-test-strategy-3',
          kind: 'oneword',
          bridge: 'Right. That real Redis comes from containers started in one place. What is that place called?',
          interviewer:
            'Which Vitest config option runs your container start-up code once, before any test worker is created, and lets you return a teardown function?',
          accepted: ['globalSetup', 'global setup', 'globalsetup'],
          explanation:
            "globalSetup runs once before the workers are created (and only if at least one test is queued), and a default export can return a teardown function. setupFiles runs per test file, which would boot a container per file. Verified against the Vitest globalSetup docs. One consequence the source guide notes: it runs even for a unit-only run, so vitest run tests/unit still boots Docker.",
        },
        {
          id: 'ax-test-strategy-4',
          kind: 'open',
          bridge: 'You said biggest hole. If you could add exactly one test tomorrow, which and why?',
          interviewer: 'If you could add exactly one test tomorrow, what would it be, and what would it have caught?',
          modelAnswer:
            "A Playwright smoke test against the real stack. Register, log in, create a project and a task, reload the page to force the refresh-cookie path, log out. Today the browser journey is only tested in pieces: the cookie, CORS and SameSite behaviour is not tested by anything.\n\nIt would have caught the Mongo-era redirect to /workspace/undefined the moment it appeared. It would also settle a question I can only argue from the code: whether the refresh cookie really is sent when the SPA and the API are on different sites.\n\nCost: it needs a running stack, so I'd run it after deploy against the real environment rather than on every pull request. Playwright's webServer option can start the app locally with reuseExistingServer, so the same test can run in both places.",
          keyPoints: [
            'Picks the journey that crosses cookie, CORS and refresh in a real browser',
            'Ties it to a real past bug (undefined workspace redirect) and an open question (SameSite across sites)',
            'Names the cost and where it runs (post-deploy, not every PR)',
            'Does not claim it exists: Playwright is deferred in the plan',
          ],
          code: {
            lang: 'typescript',
            source: `// playwright.config.ts (schematic: this file does not exist in AstriX yet)
import { defineConfig } from '@playwright/test'

export default defineConfig({
  use: { baseURL: process.env.SMOKE_BASE_URL ?? 'http://localhost:5173' },
  webServer: process.env.SMOKE_BASE_URL
    ? undefined
    : { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: !process.env.CI },
})`,
            caption: 'Schematic. webServer, url, reuseExistingServer and baseURL are the documented Playwright options.',
          },
        },
      ],
      takeaway:
        'Say the shape, the reason (real datastores for real invariants), and the biggest hole in one breath. Naming the gap first is what makes the rest believable.',
    },
    {
      id: 'ax-test-containers',
      title: 'Why testcontainers instead of mocks or SQLite',
      level: 'core',
      setup:
        "The interviewer is sceptical of slow tests. They want to know why you pay for Docker in every run instead of using an in-memory fake.",
      steps: [
        {
          id: 'ax-test-containers-1',
          kind: 'open',
          interviewer:
            'Why real Postgres and Redis containers? Mocks are faster, SQLite is lighter, and ioredis-mock exists.',
          modelAnswer:
            "Because the behaviours I most need to prove are database semantics. The restored unique constraints on invite_code, task_code and the provider pair only exist if the real migration runs. Refresh rotation is a Lua compare-and-swap and password-reset tokens depend on GETDEL, and an in-memory Redis fake doesn't promise the same scripting or atomicity. Task search uses ILIKE and left joins, and SQLite accepts SQL that Postgres rejects.\n\nSo globalSetup starts postgres:16 and redis:7 in parallel, runs the real Drizzle migrations, seeds the three roles, and publishes DATABASE_URL and REDIS_URL before any test imports the clients. It costs a Docker dependency and some cold-start time.\n\nIf pushed: it's the same migration path production uses, which kills a class of passes-locally-fails-in-prod bugs.",
          keyPoints: [
            'Invariants live in the datastore: unique indexes, Lua atomicity, GETDEL, ILIKE',
            'Real migrations run, so schema.ts and the migration cannot silently disagree',
            'Both containers start in parallel, so cold start is max(pg, redis) not the sum',
            'States the cost honestly: Docker dependency and cold start',
          ],
        },
        {
          id: 'ax-test-containers-2',
          kind: 'code-fill',
          bridge: 'Show me you know how it is wired.',
          interviewer: 'Fill in the blanks in the global setup so both containers boot in parallel with the pinned major versions.',
          lang: 'typescript',
          template: `export default async function setup() {
  [postgresContainer, redisContainer] = await ___([
    new PostgreSqlContainer("___").start(),
    new GenericContainer("redis:7").withExposedPorts(6379).start(),
  ]);
  const databaseUrl = postgresContainer.___();
  // ...run migrations, seed roles, publish DATABASE_URL / REDIS_URL
}`,
          blanks: [['Promise.all'], ['postgres:16'], ['getConnectionUri']],
          explanation:
            'Promise.all starts both containers at once. The image is pinned to the major version to match docker-compose and production. getConnectionUri() is the documented way to get a connection string from the Postgres module of testcontainers. I verified the snippet against the real global-setup.ts.',
        },
        {
          id: 'ax-test-containers-3',
          kind: 'mcq',
          bridge: 'Good. Now the honest part: what does that setup still not show you?',
          interviewer: 'Production is Neon Postgres and an external Redis. What does your container setup fail to reproduce?',
          options: [
            {
              text: 'Nothing: same major version means identical behaviour',
              why: 'Version parity by major only. Hosted-service behaviour is a different thing from the engine version.',
            },
            {
              text: 'SQL constraint behaviour',
              why: 'Constraints are exactly what the real engine does reproduce. That is the point of using it.',
            },
            {
              text: 'Neon-specific behaviour such as pooled connections, scale-to-zero wake-up and idle-connection resets, plus TLS',
              why: 'Correct. The containers are plain engines on a local network. The pool has no error handler, so idle-connection resets are exactly the kind of thing this setup cannot reveal.',
            },
            {
              text: 'Lua script semantics',
              why: 'Real Redis 7 runs the real script engine, so this is reproduced.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-test-containers-4',
          kind: 'open',
          bridge: "So can you test the failure side, like a dependency disappearing?",
          interviewer: 'Could you test what happens when Redis goes away mid-run? Do you today?',
          modelAnswer:
            "I could, and no, not today. testcontainers lets a test stop a container, so I'd start the stack, stop Redis, and assert three things: /health returns 503, login and authenticated routes fail rather than hang forever, and the process doesn't crash. Then restart Redis and assert recovery without restarting the app, since ioredis reconnects on its own.\n\nThe plan lists the degraded health path as item 18 and it isn't done. I'd say that plainly. The reason it matters is that I've reasoned about the Redis-down behaviour from code, and reasoning isn't evidence.",
          keyPoints: [
            'Stop and restart the container from the test: realistic and cheap',
            'Asserts: /health 503, requests fail fast, process survives, recovery without restart',
            'Admits plan item 18 is open: degraded paths are untested',
            '[confirm: whether plan item 18 landed after the source commit]',
          ],
        },
      ],
      takeaway:
        'Mock what you do not own (email vendor, Google); run real the things whose semantics you rely on. Be explicit about what the real thing still does not reproduce.',
    },
    {
      id: 'ax-test-isolation',
      title: 'Shared containers, per-test reset, determinism',
      level: 'core',
      setup:
        "You've told the interviewer all test files share two containers. They want to know how that stays deterministic.",
      steps: [
        {
          id: 'ax-test-isolation-1',
          kind: 'open',
          interviewer: 'Everything shares one Postgres and one Redis. How do you keep tests from seeing each other?',
          modelAnswer:
            "Four mechanisms. A global beforeEach in reset-between-tests truncates tasks, accounts, workspace_members, projects, workspaces and users with RESTART IDENTITY CASCADE and flushes all of Redis. Roles are excluded because they're reference data seeded once. Second, fileParallelism is false, because a truncate in one file would race with another file's assertions. Third, generated identifiers are unique: emails combine Date.now with a counter or a random suffix. Fourth, outside side effects are neutralised: RESEND_API_KEY is unset so the email provider only logs, and the logger is silent in tests.\n\nThe FLUSHALL has a second job. It resets the rate-limit counters. The auth limiter allows five failed attempts per fifteen minutes per IP, and every supertest call looks like one IP.",
          keyPoints: [
            'Global beforeEach: TRUNCATE ... RESTART IDENTITY CASCADE plus FLUSHALL',
            'roles is not truncated because every service assumes OWNER/ADMIN/MEMBER exist',
            'fileParallelism: false is the price of sharing containers (Vitest docs: it forces maxWorkers to 1)',
            'FLUSHALL also resets ratelimit:* counters',
          ],
        },
        {
          id: 'ax-test-isolation-2',
          kind: 'code-bug',
          bridge: 'Someone on your team "improves" the reset. What breaks?',
          interviewer: 'A teammate adds one word to the reset helper to make it more thorough. Find the line that breaks the whole suite and say how it fails.',
          code: {
            lang: 'typescript',
            source: `export const resetDatabase = async (): Promise<void> => {
  await db.execute("TRUNCATE TABLE tasks, accounts, workspace_members, projects, workspaces, users, roles RESTART IDENTITY CASCADE");
};

beforeEach(async () => {
  await resetDatabase();
});`,
            caption: 'Schematic of tests/setup/reset-between-tests.ts with an added table.',
          },
          bugLines: [2],
          explanation:
            'roles is seeded once in globalSetup and deliberately never truncated. If you empty it, the first registerUserService throws NotFoundException("Owner role not found") inside its transaction, so almost every integration and e2e test fails with a confusing error far from the cause.',
          fixedSource: `export const resetDatabase = async (): Promise<void> => {
  await db.execute("TRUNCATE TABLE tasks, accounts, workspace_members, projects, workspaces, users RESTART IDENTITY CASCADE");
};

beforeEach(async () => {
  await resetDatabase();
});`,
        },
        {
          id: 'ax-test-isolation-3',
          kind: 'mcq',
          bridge: 'Right. Another subtle one: why flush Redis and not just delete session keys?',
          interviewer: 'Why does the reset call FLUSHALL instead of only clearing session keys?',
          options: [
            {
              text: 'Because Redis keys are not deleted by TTL',
              why: 'TTL expiry works, but it is not instant for a test that needs a clean slate right now.',
            },
            {
              text: 'Because FLUSHALL is faster than DEL for one key',
              why: 'Performance is not the reason. The reason is correctness of the clean slate.',
            },
            {
              text: 'Because ioredis requires it after each connection',
              why: 'No such requirement exists.',
            },
            {
              text: 'Because rate-limit counters, tokens and session indexes also live there, and a leftover counter would start returning 429 halfway through the e2e files',
              why: 'Correct. Every supertest request comes from the same IP, so without a flush the auth limiter would trip across tests.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ax-test-isolation-4',
          kind: 'open',
          bridge: 'Fine. But then your 200 pure unit tests also pay for that.',
          interviewer: "A global beforeEach that truncates a database runs for pure unit tests too. And globalSetup boots Docker even for a unit-only run. What would you change?",
          modelAnswer:
            "Yes, that's a real inefficiency, and I'd call it out. Because setupFiles and globalSetup are global, about 200 pure unit tests each pay a TRUNCATE and FLUSHALL they don't need, and a laptop without Docker can't run any test.\n\nThe fix is Vitest projects: one unit project with no containers and no reset, and one integration project that carries globalSetup and the reset hook. One thing I'd check in the docs first: inline projects don't inherit the root globalSetup, so I'd declare it on the integration project explicitly.\n\nWin: npm run test:unit becomes fast and needs no Docker. Cost: a bit more config and two named projects to keep in sync.",
          keyPoints: [
            'Names the problem exactly: global hooks hit unit tests that do not need them',
            'Fix: Vitest projects, with globalSetup and reset only on the integration project',
            'Verified: inline projects do not inherit the root globalSetup, so declare it per project',
            '[confirm: which options (fileParallelism, timeouts) are allowed per project in your Vitest 4 version]',
          ],
          code: {
            lang: 'typescript',
            source: `import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts', 'tests/e2e/**/*.test.ts'],
          globalSetup: ['./tests/setup/global-setup.ts'],
          setupFiles: ['./tests/setup/test-env.setup.ts', './tests/setup/reset-between-tests.ts'],
        },
      },
    ],
  },
})`,
            caption: 'Proposed, not in the repo. The projects/name/inline-config shape follows the Vitest projects guide.',
          },
        },
      ],
      takeaway:
        'Shared containers trade speed for discipline: one reset hook that must be perfect, serial files, unique data. The honest next step is splitting unit from integration.',
    },
    {
      id: 'ax-test-config-import',
      title: 'Debug: the config test that reads yesterday’s environment',
      level: 'core',
      setup:
        'A pull request adds a test for the refresh-cookie Secure flag. It passes locally in the wrong environment. You are asked to review it.',
      steps: [
        {
          id: 'ax-test-config-import-1',
          kind: 'open',
          interviewer:
            "Why do the app.config tests need vi.resetModules and a dynamic import, when most tests just import what they need at the top?",
          modelAnswer:
            "Because app.config.ts computes COOKIE.SECURE as NODE_ENV not equal to development once, when the module is first imported. A static import at the top runs before the test sets process.env.NODE_ENV, and the module is cached after that, so every assertion sees the first value.\n\nSo each test sets the environment, calls vi.resetModules to drop the cache, then does a dynamic import and reads the fresh config. Vitest's docs say resetModules clears the module registry but that top-level imports can't be re-evaluated, which is why it has to be a dynamic import.\n\nIt works, but I treat it as a smell. A loadConfig(env) function would need none of this, which is exactly how findProductionConfigProblems is written.",
          keyPoints: [
            'Config is computed at import time and cached by the module system',
            'resetModules + dynamic import gives a fresh module graph; top-level imports are not re-evaluated (Vitest docs)',
            'Calls it a smell and names the fix: a pure function that takes env as a parameter',
          ],
        },
        {
          id: 'ax-test-config-import-2',
          kind: 'code-bug',
          bridge: 'Good. Review this one.',
          interviewer: 'This test is meant to prove the cookie is Secure in production. It passes even if the production branch is deleted. Which line is the bug?',
          code: {
            lang: 'typescript',
            source: `import { config } from "../../../src/config/app.config";

describe("cookie flags", () => {
  it("is true in production, so the refresh token is never sent over plain HTTP", () => {
    process.env.NODE_ENV = "production";
    expect(config.COOKIE.SECURE).toBe(true);
  });
});`,
            caption: 'Schematic. The real tests are in tests/unit/config/app.config.test.ts.',
          },
          bugLines: [1],
          explanation:
            'The static import on line 1 evaluates app.config.ts before the test body runs, so NODE_ENV was whatever the test runner set (test, which is not development, so SECURE is already true). Setting the variable afterwards changes nothing. The test would pass even with the production branch deleted. Fix: set the env, vi.resetModules(), then await import(...) inside the test.',
          fixedSource: `describe("cookie flags", () => {
  beforeEach(() => vi.resetModules());

  it("is true in production, so the refresh token is never sent over plain HTTP", async () => {
    process.env.NODE_ENV = "production";
    const { config } = await import("../../../src/config/app.config");
    expect(config.COOKIE.SECURE).toBe(true);
  });
});`,
        },
        {
          id: 'ax-test-config-import-3',
          kind: 'mcq',
          bridge: 'And how would you remove the need for this trick?',
          interviewer: 'Which design removes the need for resetModules entirely?',
          options: [
            {
              text: 'Mock process.env with vi.stubGlobal',
              why: 'It still leaves a value computed once at import time, so the cached module problem remains.',
            },
            {
              text: 'A pure function that takes the environment as a parameter, called once at startup',
              why: 'Correct. A function of its inputs is testable with plain arguments and no module cache games. findProductionConfigProblems(env) already works this way.',
            },
            {
              text: 'Run each config test in its own worker',
              why: 'It works but it is slower and hides the design smell instead of fixing it.',
            },
            {
              text: 'Read env lazily inside every consumer',
              why: 'It spreads environment reads across the codebase and makes the fail-fast check harder.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ax-test-config-import-4',
          kind: 'open',
          bridge: 'You mentioned that pure function. What does it protect?',
          interviewer: 'What does the production-config test actually protect against, and why the CHANGE_ME case?',
          modelAnswer:
            "It pins the fail-fast boot check. In production the app refuses to start if DATABASE_URL, REDIS_URL, RESEND_API_KEY, METRICS_AUTH_TOKEN or the frontend URLs are missing or point at localhost. Before that, the local-dev defaults were silent failures: Postgres connecting to localhost, emails not sent, reset links pointing at localhost, and /metrics public.\n\nCHANGE_ME is the placeholder Terraform writes into the SSM parameters for the two secrets that are set out of band, so real values never land in tfstate. The check treats it as unset, so a forgotten secret can't boot. The test builds a complete production env, replaces one key with CHANGE_ME, and asserts the problem list contains that key.",
          keyPoints: [
            'Fail fast beats silent defaults that point at localhost',
            'CHANGE_ME is the Terraform placeholder and counts as unset',
            'Test shape: complete valid env, break one key, assert the exact problem message',
          ],
          code: {
            lang: 'typescript',
            source: `it("treats the Terraform placeholder CHANGE_ME as missing, so an unset SSM secret can't boot", () => {
  const env = { ...completeProductionEnv(), METRICS_AUTH_TOKEN: "CHANGE_ME" };

  const problems = findProductionConfigProblems(env);

  expect(problems).toContain("METRICS_AUTH_TOKEN is not set");
});`,
            caption: 'From tests/unit/config/production-config.test.ts; the function itself is in src/config/production-config.ts.',
          },
        },
      ],
      takeaway:
        'A test can pass for the wrong reason. Config read at import time needs a fresh module graph, or better, a pure function of env.',
    },
    {
      id: 'ax-test-concurrency',
      title: 'Proving atomicity with concurrent tests',
      level: 'deep',
      setup:
        'The interviewer picks the refresh-token rotation and wants to know how you know it is actually safe under concurrency.',
      steps: [
        {
          id: 'ax-test-concurrency-1',
          kind: 'open',
          interviewer: 'How do you test concurrency and atomicity? Show me one.',
          modelAnswer:
            "I test against real Redis with concurrent calls. Refresh tokens are single use. The earlier version read the session, compared the stored hash, then wrote the new hash, so two requests carrying the same cookie could both pass the check. The fix is a Lua script that checks isValid, compares refreshTokenHash to the presented hash, and sets the new hash and the expiry in one step, returning rotated, reused or invalid.\n\nThe test fires two calls with Promise.all, both presenting the same current hash, and asserts the sorted outcomes equal reused and rotated. The same style proves GETDEL makes reset tokens single use. A mock can't do this: a non-atomic version passes a sequential test and only fails here.\n\n[confirm: in the source this change and its tests were uncommitted in the working tree. Say whether it has merged.]",
          keyPoints: [
            'Lua script makes check and write one atomic step (Redis docs: script execution blocks other server activity)',
            'Test: Promise.all of two rotations with the same hash, outcomes sorted equal [reused, rotated]',
            'GETDEL gives single-use consumption of reset tokens, tested the same way',
            'Be honest about status: the rotation change was uncommitted in the source working tree',
          ],
          code: {
            lang: 'typescript',
            source: `it("lets exactly one of two concurrent refreshes with the same token win", async () => {
  const sessionId = await createSession({ userId: "user-cas-3", refreshTokenHash: "current" });

  const outcomes = await Promise.all([
    compareAndRotateSessionToken(sessionId, "current", "next-a"),
    compareAndRotateSessionToken(sessionId, "current", "next-b"),
  ]);

  expect(outcomes.sort()).toEqual(["reused", "rotated"]);
});`,
            caption: 'tests/integration/redis/session.service.integration.test.ts (verified against the repo). The implementation is src/services/redis/session.service.ts:66-72.',
          },
        },
        {
          id: 'ax-test-concurrency-2',
          kind: 'mcq',
          bridge: "Hold on. That's one ioredis connection.",
          interviewer: 'Promise.all on one ioredis connection writes both commands to one socket in order. Does that test really exercise a race?',
          options: [
            {
              text: 'Yes, fully: both requests are truly simultaneous',
              why: 'On one socket the commands are sent in order and the server runs them one at a time anyway, so it is not a full race.',
            },
            {
              text: 'No, it proves nothing',
              why: 'Too strong. With separate awaited commands the JavaScript await would let the second read run before the first write, so the test does fail for a non-atomic version.',
            },
            {
              text: 'Partly. It proves the check and write are one unit, because a two-round-trip implementation would let the second read interleave before the first write',
              why: 'Correct. Redis runs a script as one step, so the test mainly guards against someone replacing the script with separate commands. Stronger: separate connections, many repetitions, or concurrent HTTP requests.',
            },
            {
              text: 'It only tests ioredis, not Redis',
              why: 'The behaviour under test is the server-side script, which ioredis merely sends.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-test-concurrency-3',
          kind: 'oneword',
          bridge: 'Right. And the reset tokens?',
          interviewer: 'Which Redis command (6.2+) reads and deletes a key in one atomic step, making a password-reset token single use?',
          accepted: ['GETDEL', 'getdel'],
          explanation:
            'GETDEL returns the value and removes the key atomically, so two concurrent consumers cannot both get the user id. The source test runs two concurrent consumeToken calls and asserts exactly one resolves the userId and the other gets null.',
        },
        {
          id: 'ax-test-concurrency-4',
          kind: 'code-fill',
          bridge: 'Show me the script from memory.',
          interviewer: 'Fill in the return values of the compare-and-rotate script.',
          lang: 'text',
          template: `if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return '___' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return '___' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return '___'`,
          blanks: [['invalid'], ['reused'], ['rotated']],
          explanation:
            'A missing or invalidated session returns invalid, a stale hash means an older token was presented (reuse, treated as theft), and success returns rotated after writing the new hash and re-arming the TTL. It touches only KEYS[1], which is also what Redis Cluster requires of a script.',
        },
        {
          id: 'ax-test-concurrency-5',
          kind: 'open',
          bridge: "Last angle. What does the loser experience?",
          interviewer: 'What does the user experience when they lose that race, and what would you do about it?',
          modelAnswer:
            "The loser gets reused, and the service treats reused as theft: it deletes the whole session. In the browser the axios interceptor single-flights refresh inside one tab, with an isRefreshing flag and a queue. But two tabs share one cookie and are separate JavaScript contexts, so two tabs refreshing at the same moment could present the same cookie, and the loser logs the user out of that device.\n\nI'd flag that as a weak spot rather than claim it's handled. The usual mitigation is a short grace window: store the previous hash too and accept it once within a few seconds, returning the same new token. The cost is a slightly longer window in which a stolen previous token works. Before building it I'd add a metric for reuse outcomes, so I can tell tab races from theft.",
          keyPoints: [
            'Names the false positive: two tabs, one cookie, no grace window',
            'Mitigations: grace window with a previous hash, or a cross-tab lock',
            'Security cost of the grace window is stated',
            'Wants a reuse metric first to separate tabs from theft',
          ],
        },
      ],
      takeaway:
        'A concurrency test is only as strong as the race it creates. Say what it proves, what it does not, and what the product consequence of losing is.',
    },
    {
      id: 'ax-test-time',
      title: 'Testing TTLs, token expiry and JWT iat',
      level: 'core',
      setup: 'The interviewer notices tests that sleep for 1.1 seconds and asks if that is an anti-pattern.',
      steps: [
        {
          id: 'ax-test-time-1',
          kind: 'open',
          interviewer: 'I see real sleeps in your tests. How do you test time, and isn’t sleep an anti-pattern?',
          modelAnswer:
            "A sleep that guesses when an async thing finishes is an anti-pattern. A sleep that waits for a real expiry is the test. Redis TTLs run on the server's clock, and Node fake timers can't advance that, so I set a one-second TTL, sleep 1.1 seconds and assert the key is gone. There are three of those, for sessions, single-use tokens and the cache helper.\n\nThe fourth sleep is for JWTs. The iat claim has one-second resolution, so a refresh token signed in the same second is byte-identical, which would defeat the reuse test. In total it's about 4.4 seconds of waiting.\n\nWhere I control the clock, I'd rather inject it than sleep, and I'd say so.",
          keyPoints: [
            'Real server-side expiry cannot be advanced by fake timers',
            'iat is in seconds (NumericDate), so same-second tokens can be identical',
            'Total cost about 4.4 s; margin is 100 ms and only the client side can stretch',
            'Admits injecting a clock is better where we control it',
          ],
        },
        {
          id: 'ax-test-time-2',
          kind: 'oneword',
          bridge: 'Right. What unit is iat in?',
          interviewer: 'What resolution (unit) does the JWT iat claim have, which is why the test sleeps 1.1 s?',
          accepted: ['seconds', 'second', 'one second', '1 second', 'numericdate'],
          explanation:
            'iat, exp and nbf are NumericDate values: seconds since the epoch, so two tokens signed within the same second can be identical. Verified against the jsonwebtoken README.',
        },
        {
          id: 'ax-test-time-3',
          kind: 'code-bug',
          bridge: 'Try this reviewer exercise.',
          interviewer: 'This TTL test is flaky in the opposite direction: it can fail on a fast machine. Which line is wrong?',
          code: {
            lang: 'typescript',
            source: `it("expires the session after the TTL", async () => {
  const id = await createSession({ userId: "u1", refreshTokenHash: "h", ttlSeconds: 1 });
  await sleep(500);
  expect(await getSession(id)).toBeNull();
});`,
            caption: 'Schematic: the real createSession signature may differ. The shape of the mistake is the point.',
          },
          bugLines: [3],
          explanation:
            'It sleeps 500 ms against a 1 s TTL, so the key is still alive and the assertion fails. The repo sleeps 1100 ms against a 1000 ms TTL, which leaves 100 ms of margin. Redis also expires lazily on access, so a read after the TTL returns nil even if its background sweep has not run.',
          fixedSource: `it("expires the session after the TTL", async () => {
  const id = await createSession({ userId: "u1", refreshTokenHash: "h", ttlSeconds: 1 });
  await sleep(1100);
  expect(await getSession(id)).toBeNull();
});`,
        },
        {
          id: 'ax-test-time-4',
          kind: 'open',
          bridge: 'So how would you remove the JWT sleep?',
          interviewer: 'How would you inject a clock for the JWT case, and what else about time do you test?',
          modelAnswer:
            "jsonwebtoken lets me pass an explicit iat in the payload when signing, and a clockTimestamp option when verifying, so I can pin both. I'd give the session service a now() dependency, defaulting to the real clock, and the test would advance it by a second. It's a small seam and it removes one sleep and one rare source of flake.\n\nFor expiry arithmetic like calculateExpiryDate and ttlSecondsUntil, I keep the logic pure so a unit test needs no waiting at all. And the access token expiry has a unit test that verifies a token whose exp is already in the past and expects Token expired, because the client's refresh path depends on a 401.",
          keyPoints: [
            'iat in payload and clockTimestamp on verify are documented jsonwebtoken options',
            'Inject a now() into the session service',
            'Keep duration math pure so it needs no sleeping',
            'Expired-token test supports the client refresh path',
          ],
        },
      ],
      takeaway:
        'Wait for real expiry when the server owns the clock; inject a clock when you own it; keep the arithmetic pure.',
    },
    {
      id: 'ax-test-doubles',
      title: 'Fakes, spies and mocks: choosing and misusing them',
      level: 'core',
      setup: 'The interviewer asks you to justify the mix of test doubles in the repo.',
      steps: [
        {
          id: 'ax-test-doubles-1',
          kind: 'open',
          interviewer: 'Mock, stub, spy, fake: how do you choose, and where does this repo use each?',
          modelAnswer:
            "I choose by what the test asserts. If I assert on the output of real behaviour I prefer a fake or the real thing. If I must assert an interaction at a boundary I own, I use a spy. I avoid strict mocks that encode the implementation.\n\nConcretely: the logger redaction test uses a fake, a Writable sink that captures real pino output, and asserts a secret string is absent, so it survives refactors of how redaction is configured. The auth integration tests use vi.spyOn on the email provider with a stubbed implementation, because the raw reset token is hashed before storage and only appears in the outgoing URL. I read it from the spy's call arguments. For the Resend SDK I use vi.doMock per test, because that's a boundary I can't call. And Postgres and Redis are real, because uniqueness, ILIKE and Lua are the behaviour under test.",
          keyPoints: [
            'Fake: Writable sink for pino output',
            'Spy with stub: capture the reset token at the email boundary',
            'Module mock only for third parties you cannot call',
            'Real Postgres and Redis for semantics you rely on',
          ],
        },
        {
          id: 'ax-test-doubles-2',
          kind: 'code-bug',
          bridge: 'Review this security regression test.',
          interviewer: 'This test claims to prove a live reset URL is never logged when no email key is configured. It can never fail. Which line?',
          code: {
            lang: 'typescript',
            source: `it("never logs the live reset URL when RESEND_API_KEY is unset", async () => {
  const warnSpy = vi.spyOn(logger, "warn");

  await sendPasswordResetEmail("user@example.com", "https://example.com/reset-password?token=live-token-123");

  expect(JSON.stringify(warnSpy.mock.calls)).toContain("live-token-123");
});`,
            caption: 'Schematic of tests/unit/providers/email.provider.test.ts with an inverted assertion.',
          },
          bugLines: [6],
          explanation:
            'The assertion is inverted: toContain passes when the token IS logged, so it would pass on the very leak it is meant to prevent. It must be not.toContain. (It would fail today because the code correctly omits the link, which at least makes the mistake visible, but a test must express the intent.)',
          fixedSource: `it("never logs the live reset URL when RESEND_API_KEY is unset", async () => {
  const warnSpy = vi.spyOn(logger, "warn");

  await sendPasswordResetEmail("user@example.com", "https://example.com/reset-password?token=live-token-123");

  expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("live-token-123");
});`,
        },
        {
          id: 'ax-test-doubles-3',
          kind: 'mcq',
          bridge: 'Fine. Now defend not mocking the ORM.',
          interviewer: 'What is wrong with mocking the database layer to test a service?',
          options: [
            {
              text: 'The test asserts which calls were made, which is the implementation, and says nothing about SQL, constraints or transaction behaviour',
              why: 'Correct. The Mongo-era suite mocked every model and a missing unique index was invisible; the Drizzle port lost three of them.',
            },
            {
              text: 'Nothing, it is faster and equally accurate',
              why: 'Faster, but not equally accurate. The mock tells you the code called the mock.',
            },
            {
              text: 'Mocks cannot return rows',
              why: 'They can; that is not the problem.',
            },
            {
              text: 'ORMs cannot be mocked in Vitest',
              why: 'They can be mocked. The issue is what the test proves.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-test-doubles-4',
          kind: 'open',
          bridge: 'You use vi.hoisted in the client. Why?',
          interviewer: 'In the frontend axios test you used vi.hoisted. What problem does it solve, and what does restoreAllMocks do in afterEach?',
          modelAnswer:
            "vi.mock factories are hoisted above the imports, so a factory can't reference a normal const declared lower in the file, because that variable isn't initialised yet. vi.hoisted runs its callback at hoist time and returns the value, so the mock can capture the interceptor callbacks off a mocked axios.create, and the test can call them directly. The Vitest docs describe it as running code before the imports.\n\nvi.restoreAllMocks in afterEach restores the original implementations of spies created with vi.spyOn. Without it, the spy on the email provider from one test would leak into the next, which is a classic order-dependence bug. It doesn't clear call history or touch automocks, per the docs, so I don't treat it as a full reset.",
          keyPoints: [
            'vi.mock is hoisted, so factories cannot use later consts; vi.hoisted fixes that',
            'The test calls captured interceptors directly: white-box, cannot see cookies or CORS',
            'restoreAllMocks restores vi.spyOn spies only; it does not clear history or reset implementations',
          ],
        },
      ],
      takeaway:
        'Assert on observable outcomes at the boundaries you own, and run real the things whose semantics are the point.',
    },
    {
      id: 'ax-test-contract',
      title: 'Debug: login redirected to /workspace/undefined',
      level: 'deep',
      setup:
        'After the Mongo to Postgres port, every test was green, yet login redirected to /workspace/undefined. The interviewer wants the whole story and the fix.',
      steps: [
        {
          id: 'ax-test-contract-1',
          kind: 'open',
          interviewer: 'Tell me about the contract tests. Why do they exist and how do they work?',
          modelAnswer:
            "They exist because of a real incident. After the Postgres port the API returned id and currentWorkspaceId, but the client still read _id and currentWorkspace._id. Login redirected to /workspace/undefined, member removal sent a membership id where the route wanted a user id, and permissions were read from an array the backend never sent. The client tests passed because they mocked the old shapes.\n\nI fixed the client and added typed fixture builders, so a type change breaks the tests at compile time. Then I added six supertest cases that call login, current user, workspaces, members, projects and tasks against the real stack and validate the body with zod schemas copied from the client types. They're non-strict, so extra fields are fine, but a missing or renamed field fails with a readable issue list. They pin nullability too.",
          keyPoints: [
            'Root cause: client mocks encoded the old shape; a mock is a claim about another system',
            'Two-sided fix: typed fixtures fail tsc on the client, zod contract tests fail on the server',
            'Non-strict objects: additive changes pass, renames and removals fail',
            'Commit refs: 6c162d2 (client) and 80a5545 (contract tests)',
          ],
          code: {
            lang: 'typescript',
            source: `const id = z.uuid();
const timestamp = z.string().datetime({ offset: true });

const userSchema = z.object({
  id,
  name: z.string().nullable(),
  email: z.string(),
  profilePicture: z.string().nullable(),
  isEmailVerified: z.boolean(),
  currentWorkspaceId: id.nullable(),
  createdAt: timestamp,
});

const expectShape = (schema: z.ZodType, body: unknown): void => {
  const result = schema.safeParse(body);
  expect(result.success ? [] : result.error.issues).toEqual([]);
};`,
            caption: 'backend/tests/e2e/contract.e2e.test.ts (verified). The expectShape trick makes Vitest print the zod issues as the diff.',
          },
        },
        {
          id: 'ax-test-contract-2',
          kind: 'code-bug',
          bridge: 'A new contributor tightens the schema. Is that an improvement?',
          interviewer: 'A contributor makes the user schema stricter "to catch more". It will break on harmless backend changes. Which line?',
          code: {
            lang: 'typescript',
            source: `const userSchema = z
  .object({ id: z.uuid(), email: z.string(), currentWorkspaceId: z.uuid().nullable() })
  .strict();

expectShape(userSchema, res.body.user);`,
            caption: 'Schematic.',
          },
          bugLines: [3],
          explanation:
            'strict() rejects unknown keys, so adding a new optional field on the backend would fail the consumer contract. A consumer contract should fail on missing or renamed fields and tolerate additions. Keep the default z.object, which ignores extra fields.',
          fixedSource: `const userSchema = z.object({ id: z.uuid(), email: z.string(), currentWorkspaceId: z.uuid().nullable() });

expectShape(userSchema, res.body.user);`,
        },
        {
          id: 'ax-test-contract-3',
          kind: 'mcq',
          bridge: 'Why not use a proper tool for this?',
          interviewer: 'Why did you copy zod schemas instead of using Pact or OpenAPI-generated types?',
          options: [
            {
              text: 'Pact does not support TypeScript',
              why: 'It does; that is not the reason.',
            },
            {
              text: 'Zod can generate OpenAPI automatically in this repo',
              why: 'Not wired up here; that is a future option, not the current state.',
            },
            {
              text: 'Contract tests are not needed with TypeScript',
              why: 'The client and server are separate compile units, and the bug happened exactly because nothing connected them.',
            },
            {
              text: 'One consumer in the same monorepo does not justify a broker and publishing pipeline, and the repo’s Swagger has schemas but no documented paths. The cost is duplication',
              why: 'Correct. It is a deliberate cheap shortcut. Its weakness is that the schemas are copies and must be edited in the same PR as the client types.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ax-test-contract-4',
          kind: 'open',
          bridge: 'And how do you remove the copying?',
          interviewer: 'Duplicated schemas can still drift. How would you fix that, and what can a contract test still not catch?',
          modelAnswer:
            "I'd move the zod schemas into a shared workspace package imported by both sides, derive the client's TypeScript types with z.infer, and optionally have the axios layer parse responses at runtime in non-production builds. Then one definition is both the compile-time type and the test oracle. The alternative is OpenAPI first, but the repo's Swagger has no documented paths.\n\nWhat a shape test doesn't catch: a field that keeps its name and type but changes meaning, status code changes, header and cookie changes, and every endpoint outside the six cases, such as create and update responses, the sessions list and analytics.\n\nTo check it works, I'd rename a field in a throwaway branch and watch the readable zod failure.",
          keyPoints: [
            'Shared schema package plus z.infer removes the duplication',
            'Honest limits: semantics, status codes, cookies, uncovered endpoints',
            'Verification step: deliberately break it in a throwaway branch',
          ],
        },
      ],
      takeaway:
        'A mock is a claim about another system. Something has to check the claim: types on the client, a contract test on the server.',
    },
    {
      id: 'ax-test-overclaim',
      title: 'Debug: the test whose name promises more than it checks',
      level: 'deep',
      setup:
        'You are reading your own e2e file critically and spot a test that claims more than it asserts. The interviewer asks if you would delete or rewrite it.',
      steps: [
        {
          id: 'ax-test-overclaim-1',
          kind: 'open',
          interviewer: 'Which tests in this repo would you delete or rewrite?',
          modelAnswer:
            "Three candidates. First, the e2e test titled that the full password-reset flow rotates the password and revokes existing sessions. Its body only calls forgot-password and then asserts the old session list is still non-empty. It never completes the reset and asserts nothing about revocation. A test whose name promises more than it checks is worse than no test, because it earns trust it hasn't earned.\n\nSecond, tests with stale Mongo-era header comments, like the roleGuard one claiming every other file mocks it. Third, one that pins an accident: the e2e that expects 401 for a non-member of a workspace. I consider 403 or 404 correct, so I'd change code and test together in one commit and say so in the pull request.",
          keyPoints: [
            'Named test is e2e auth.routes.e2e.test.ts:88-97; verified in the repo',
            'The service-level integration test does cover the real reset round trip',
            'Stale comments mislead the next reader',
            'Pinning a current accident (401 for non-member) makes the right change harder',
          ],
        },
        {
          id: 'ax-test-overclaim-2',
          kind: 'code-bug',
          bridge: 'Show me where it lies.',
          interviewer: 'Here is that test. Which line is the real problem: it asserts the opposite of what the title promises.',
          code: {
            lang: 'typescript',
            source: `it("full password-reset flow rotates the password and revokes existing sessions", async () => {
  const { email, authHeader } = await registerAndLogin(app);

  const forgotRes = await request(app).post("/api/auth/forgot-password").send({ email });
  expect(forgotRes.status).toBe(200);

  const sessionsRes = await request(app).get("/api/auth/sessions").set("Authorization", authHeader);
  expect(sessionsRes.body.sessions.length).toBeGreaterThan(0);
});`,
            caption: 'Condensed from tests/e2e/auth.routes.e2e.test.ts:88-97.',
          },
          bugLines: [8],
          explanation:
            'The final assertion says the sessions still exist, which is the opposite of revoked, and the reset was never performed (no token captured, no reset call, no login with the new password). Line coverage counts all of this as covered, which is why the 90 percent gate cannot catch it.',
          fixedSource: `it("resetting the password revokes existing sessions and the new password works", async () => {
  const spy = vi.spyOn(emailProvider, "sendPasswordResetEmail").mockResolvedValue(undefined);
  const { email, authHeader } = await registerAndLogin(app);

  await request(app).post("/api/auth/forgot-password").send({ email });
  const token = new URL(spy.mock.calls[0][1]).searchParams.get("token");
  const resetRes = await request(app).post("/api/auth/reset-password").send({ token, password: "NewPassword1!" });

  expect(resetRes.status).toBe(200);
  const oldSession = await request(app).get("/api/auth/sessions").set("Authorization", authHeader);
  expect(oldSession.status).toBe(401);
});`,
        },
        {
          id: 'ax-test-overclaim-3',
          kind: 'mcq',
          bridge: 'What kind of tool would have exposed that?',
          interviewer: 'Which technique would have exposed that test as weak even with high line coverage?',
          options: [
            {
              text: 'Raising the coverage threshold to 100 percent',
              why: 'The test already executes the lines. More coverage does not make its assertions meaningful.',
            },
            {
              text: 'Mutation testing, for example with Stryker, which flips behaviour and checks whether any test fails',
              why: 'Correct. If you delete the session-revocation call and no test fails, the mutant survives. The surviving-mutant report is the honest coverage number.',
            },
            {
              text: 'Snapshot testing the response',
              why: 'It would freeze whatever the response is, including a meaningless one.',
            },
            {
              text: 'Running the test twice',
              why: 'Repetition finds flakiness, not weak assertions.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ax-test-overclaim-4',
          kind: 'open',
          bridge: 'How do you rewrite it safely?',
          interviewer: 'How do you replace a weak test without losing coverage, and would you gate on mutation score?',
          modelAnswer:
            "Add the stronger test first, see it pass against the current code, then delete the weak one. For the reset flow I'd capture the token by spying the email provider, call reset, assert the old session is rejected and that login with the new password works.\n\nI wouldn't run mutation testing per pull request, because every mutant reruns a Docker-backed suite. I'd scope Stryker to auth.service and the Redis services and run it nightly, then gate on a mutation score for those directories only once it's stable.\n\nFor the 401 case, a rewrite is a breaking API change, so I'd change code and test in one commit, covered by the contract and e2e tests on both sides.",
          keyPoints: [
            'Strengthen first, delete second',
            'Spy at the email boundary to obtain the token',
            'Mutation testing scoped and scheduled because of container cost',
            '[confirm: the reset-password route path and body shape in your branch before quoting]',
          ],
        },
      ],
      takeaway:
        'Coverage shows what ran, not what was checked. A misnamed test is a trust bug.',
    },
    {
      id: 'ax-test-coverage-ci',
      title: 'What the coverage gate and CI really tell you',
      level: 'core',
      setup: 'The interviewer has seen "90/85/90/90" in the config and wants to know what you believe it proves.',
      steps: [
        {
          id: 'ax-test-coverage-ci-1',
          kind: 'open',
          interviewer: 'What does your 90/85/90/90 coverage threshold actually tell you?',
          modelAnswer:
            "It tells me a floor of code executed during tests, enforced in two places: the pull request check and the deploy workflow's verify job, so a direct push to main can't ship untested code. It doesn't tell me assertions are meaningful. I have a counterexample: the e2e test titled as proving a password reset revokes sessions runs the forgot-password route and checks the session list is still non-empty.\n\nThere are also exclusions. google.provider.ts is excluded with a comment saying there's no live Google double, although a unit test file for it exists. And I haven't run the coverage report on the Postgres suite, so I can only say what's configured, not what's achieved.\n\nIf pushed: I'd move to per-directory thresholds near 100 on auth and the Redis services, plus diff coverage on changed lines.",
          keyPoints: [
            'Thresholds are statements 90, branches 85, functions 90, lines 90 with the v8 provider',
            'Gate runs in pr-check.yml and in the deploy verify job',
            'Coverage is a floor, not evidence of meaningful assertions',
            'Does not quote a measured percentage: [confirm: run npm run test:coverage and note the figure and date]',
          ],
        },
        {
          id: 'ax-test-coverage-ci-2',
          kind: 'code-fill',
          bridge: 'Show me the config.',
          interviewer: 'Complete the coverage section of the Vitest config.',
          lang: 'typescript',
          template: `coverage: {
  provider: "___",
  include: ["src/**/*.ts"],
  thresholds: {
    statements: 90,
    branches: ___,
    functions: 90,
    lines: 90,
  },
},`,
          blanks: [['v8'], ['85']],
          explanation:
            'The backend uses the v8 provider (the @vitest/coverage-v8 package is in devDependencies) with a lower branch threshold of 85, because defensive else-paths and error mapping are harder to cover. The gradient is a convention, not derived from risk.',
        },
        {
          id: 'ax-test-coverage-ci-3',
          kind: 'mcq',
          bridge: 'Why run the tests twice?',
          interviewer: 'The same coverage-gated tests run in the pull request check and again in a verify job in the deploy workflow. Why is that not just waste?',
          options: [
            {
              text: 'The deploy job needs the coverage artifact from the PR run',
              why: 'Nothing is reused; the workflow runs lint, build and tests itself.',
            },
            {
              text: 'Testcontainers cannot run in the PR check',
              why: 'GitHub-hosted ubuntu runners provide Docker, so it can.',
            },
            {
              text: 'Deploys run on push to main, so they must not rely on branch protection having run the tests: a direct push or a merge with checks skipped would otherwise ship untested code',
              why: 'Correct. This is the reason in the workflow comment. The cost is duplicated minutes, which is a deliberate trade.',
            },
            {
              text: 'To measure flakiness',
              why: 'That is not the stated purpose and a single rerun is a poor flake detector.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-test-coverage-ci-4',
          kind: 'open',
          bridge: 'And what is wrong with the CI?',
          interviewer: 'Name three real weaknesses in how CI gates this, not generic ones.',
          modelAnswer:
            "From the workflows: first, the ECR scan step in the deploy only fails on CRITICAL, while the PR Trivy gate fails on CRITICAL and HIGH, so the two gates disagree. Second, third-party actions are pinned by tag, not commit SHA, and a tag is mutable, so a compromised action repo could run inside a job that holds AWS credentials. Third, the task definition runs a mutable latest tag, so rollback means re-pointing latest through a separate workflow instead of reverting to a task definition revision.\n\nAnd no post-deploy smoke test: the workflow stops at deployment complete.\n\nOn the plus side the PR check has a migration drift check: drizzle-kit check, then generate, and fail if git status shows new files in the migrations folder.",
          keyPoints: [
            'Scan gates disagree: CRITICAL-only in deploy, CRITICAL+HIGH in PR',
            'Tag-pinned actions are mutable; SHA pinning is immutable',
            'Mutable latest tag makes rollback indirect',
            'No post-deploy smoke test',
          ],
        },
      ],
      takeaway:
        'Coverage is a floor you enforce twice; the real quality bar lives in what the assertions say.',
    },
    {
      id: 'ax-test-frontend-k6',
      title: 'Frontend tests and the k6 load suite',
      level: 'core',
      setup: 'The interviewer moves to the two layers of the suite you called weakest: the SPA tests and the load test.',
      steps: [
        {
          id: 'ax-test-frontend-k6-1',
          kind: 'open',
          interviewer: 'How do you test the frontend, and why did it miss the _id bug?',
          modelAnswer:
            "The client uses Vitest with jsdom, React Testing Library and user-event. A renderWithProviders helper wraps components in a fresh QueryClient with retries off, a MemoryRouter, the nuqs adapter and the toaster. API modules are mocked with vi.mock.\n\nThe bug slipped through because the mock was the contract. When the backend changed to id and currentWorkspaceId, the hand-written mock objects still said _id, so every test stayed green against a world that no longer existed.\n\nThe fix has three layers: rewrite the types to the real responses, add typed fixture builders so fixture drift fails tsc, and add backend contract tests. I'd also consider MSW so the real api module and interceptors run, though its handlers are hand-written too, so it wouldn't fix drift unless they share the schemas.",
          keyPoints: [
            '22 test files, about 70 cases; CI runs npm run test only, no client coverage threshold',
            'Module mocks encode assumptions; typed fixtures make the mock fail tsc when types change',
            'MSW intercepts at the network layer but does not by itself stop drift',
            'No axe accessibility run and no browser E2E',
          ],
        },
        {
          id: 'ax-test-frontend-k6-2',
          kind: 'oneword',
          bridge: 'Moving to load. Which executor did you pick?',
          interviewer: 'Which k6 executor did you use so each iteration picks a different user via iterationInTest modulo NUM_USERS?',
          accepted: ['shared-iterations', 'shared iterations', 'sharediterations'],
          explanation:
            'shared-iterations runs a fixed total number of iterations shared across VUs. The k6 docs warn that iterations are not evenly distributed across VUs, which is fine here because the user is chosen from the global iteration number, not from the VU.',
        },
        {
          id: 'ax-test-frontend-k6-3',
          kind: 'code-bug',
          bridge: 'Look at this threshold block.',
          interviewer: 'This k6 options block is supposed to fail the run on errors or slow creates. One line makes it pass when the system is badly broken. Which?',
          code: {
            lang: 'typescript',
            source: `export const options = {
  thresholds: {
    http_req_failed: ["rate>0.05"],
    "http_req_duration{scenario:task_crud}": ["p(95)<1000"],
  },
};`,
            caption: 'Schematic of backend/loadtest/scenarios.js thresholds. The repo uses rate<0.05 and p(95)<1000.',
          },
          bugLines: [3],
          explanation:
            'A k6 threshold is the condition that must be true for the run to pass. rate>0.05 passes only when more than 5 percent of requests fail. It must be rate<0.05.',
          fixedSource: `export const options = {
  thresholds: {
    http_req_failed: ["rate<0.05"],
    "http_req_duration{scenario:task_crud}": ["p(95)<1000"],
  },
};`,
        },
        {
          id: 'ax-test-frontend-k6-4',
          kind: 'open',
          bridge: 'So what did the load test prove?',
          interviewer: 'What does your k6 suite prove, and what does it not?',
          modelAnswer:
            "It proves correctness under concurrency with a diverse population: many distinct users doing mixed workspace, project and task creates and deletes, with no failed requests in the clean runs. It exercises per-user auth and role checks, not one hot account.\n\nIt does not prove capacity. The README is candid: the same config failed the p95 threshold by about double on one run and passed at p95 55 to 101 ms on another with no code change, the backend was OOM-killed on a laptop, and runs lasted minutes. So I wouldn't quote a number. There's no stress run to find the ceiling and no soak run for leaks.\n\nThe lesson I'd highlight: two runs had zero failed requests while every latency threshold failed, and my run script reported zero errors. I changed it to read the threshold results and fail.",
          keyPoints: [
            'Regression load test, not a capacity benchmark (per the repo README)',
            'Run-to-run variance of about 2x on one machine',
            'k6 skips teardown if setup throws, so fixtures are persistent find-or-create (k6 docs)',
            'Both limiters must be raised for one-IP load generation',
            '[confirm: the exact VU counts and numbers before quoting any; the README holds them]',
          ],
        },
      ],
      takeaway:
        'Be exact about what a load test can claim: correctness at the scale you ran, not capacity.',
    },
    {
      id: 'ax-test-prod-gap',
      title: 'Green tests, broken production',
      level: 'deep',
      setup: 'The interviewer asks the curveball: all tests pass, production is down. What can your suite not see?',
      steps: [
        {
          id: 'ax-test-prod-gap-1',
          kind: 'open',
          interviewer: 'Your tests are green but production broke. What kinds of failure can this suite not see?',
          modelAnswer:
            "Several, and I can list them from the repo. One, environment and wiring: Terraform, SSM secrets, the task definition, the ALB health check. The app can pass every test and fail to boot, which is why production config fails fast. Two, cross-origin cookie behaviour: the SPA and API are on different origins, the refresh cookie is SameSite Lax, and nothing tests that a real browser sends it. Three, degraded dependencies: Redis or Postgres down or slow. Four, scale effects like pool exhaustion or a shared NAT IP. Five, a client and server shape mismatch outside the six contract cases. Six, supply chain.\n\nThe remedy is a thin smoke test after deploy plus failure tests with testcontainers.",
          keyPoints: [
            'Wiring and secrets, cookies across origins, degraded dependencies, scale, contract gaps, supply chain',
            'Each item is tied to something specific in this repo',
            'Remedy: post-deploy smoke test plus dependency-failure tests',
          ],
        },
        {
          id: 'ax-test-prod-gap-2',
          kind: 'mcq',
          bridge: 'Fine. What does the ECS circuit breaker buy you?',
          interviewer: 'The service has deployment_circuit_breaker with rollback enabled. Which failure does it cover?',
          options: [
            {
              text: 'New tasks that cannot reach a healthy state, including a crash from the fail-fast production config',
              why: 'Correct. It rolls the deployment back to the last good task set. Logic bugs that pass health checks are invisible to it.',
            },
            {
              text: 'Any bug that returns wrong data',
              why: 'It watches whether new tasks become healthy, not whether responses are correct.',
            },
            {
              text: 'A bad database migration',
              why: 'The migration runs as a separate one-off task before the service update; a failed migration stops the workflow before rollout.',
            },
            {
              text: 'A slow query',
              why: 'Latency does not fail a health check unless it times out the check.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-test-prod-gap-3',
          kind: 'open',
          bridge: 'So what do you add after the deploy?',
          interviewer: 'Sketch the post-deploy smoke test. What does it hit, where does it run, and what happens on failure?',
          modelAnswer:
            "It hits /health, which proves the database and Redis are connected, then logs in with a dedicated synthetic user, does one authenticated read, and does a refresh round trip with the cookie. It runs in the deploy workflow after aws ecs wait services-stable. services-stable only says the tasks are healthy per the container and ALB checks. It says nothing about auth working.\n\nOn failure it triggers the rollback workflow. The synthetic user must be a dedicated account in its own workspace, with credentials in SSM and excluded from analytics. A login every few minutes is well below the failed-login limit, because successful logins don't count.",
          keyPoints: [
            '/health, login, authenticated read, refresh with cookie',
            'Runs after services-stable; failure triggers the rollback workflow',
            'Dedicated synthetic user, secret in SSM',
            'Today the workflow stops at deployment complete: not built yet',
          ],
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -euo pipefail
BASE="\${SMOKE_BASE_URL:?set SMOKE_BASE_URL}"

curl -fsS "$BASE/health" | grep -q '"OK"'

TOKEN=$(curl -fsS -c jar.txt -X POST "$BASE/api/auth/login" \\
  -H 'content-type: application/json' \\
  -d "{\\"email\\":\\"$SMOKE_EMAIL\\",\\"password\\":\\"$SMOKE_PASSWORD\\"}" | jq -r .access_token)

curl -fsS "$BASE/api/user/current" -H "authorization: Bearer $TOKEN" >/dev/null
curl -fsS -b jar.txt -c jar.txt -X POST "$BASE/api/auth/refresh" >/dev/null`,
            caption: 'Schematic, not in the repo. The /health body check is [confirm: the exact response shape before using grep].',
          },
        },
        {
          id: 'ax-test-prod-gap-4',
          kind: 'open',
          bridge: 'If you only had a day?',
          interviewer: 'What is the cheapest improvement with the highest payoff for the test suite?',
          modelAnswer:
            "Split the Vitest config into unit and integration projects, so the unit run needs no Docker and no per-test database reset. Then add the degraded-dependency tests from plan item 18: /health returns 503 when Redis stops, the rate limiter returns 429 on the sixth bad login, and a role by route matrix.\n\nWhy those: the first makes the feedback loop fast enough that people run it, and the second set converts reasoning about failure into evidence. A role by route matrix generated from the router definitions would also fail the build when someone adds a route with no permission entry.",
          keyPoints: [
            'Vitest projects first: speed makes tests used',
            'Item 18 tests: 503, 429, authorisation matrix',
            'Matrix generated from routes closes the convention gap',
          ],
        },
      ],
      takeaway:
        'List what your tests cannot see, then add the thinnest real-environment check that covers it.',
    },
    // ───────────────────────── Part B: cross-layer ─────────────────────────
    {
      id: 'ax-sd-design',
      title: 'Design this application in 45 minutes',
      level: 'core',
      setup: 'A system-design round with a twist: the interviewer asks you to design the thing you already built.',
      steps: [
        {
          id: 'ax-sd-design-1',
          kind: 'open',
          interviewer: 'Design this application from scratch. What do you draw?',
          modelAnswer:
            "First I clarify scope: a multi-tenant work tracker. Tenants are workspaces, users can belong to several, roles are owner, admin, member, and the entities are project and task. Non-functional: read-heavy, a few seconds of staleness is fine, session security is non-negotiable, one small team operates it.\n\nThen the picture: a React SPA on S3 and CloudFront, a stateless Express API behind an ALB on ECS Fargate across two AZs, Postgres as the system of record because the data is relational with real invariants, and Redis for TTL-shaped things: sessions, single-use tokens and rate-limit counters. Auth is a 15 minute access JWT in memory plus a rotating refresh token in an httpOnly cookie, bound to a server-side session so I can revoke. Infrastructure is Terraform, CI uses OIDC into AWS, migrations run as a one-off task.\n\nThat's what the repo is, and I can say where it's thin: one environment, no email queue, no cache layer wired in.",
          keyPoints: [
            'Clarifies scope and non-functionals before drawing',
            'Postgres for relational invariants; Redis for TTL-shaped state',
            'Server-bound sessions so revocation works',
            'States gaps: single environment, inline email, cacheAside helper unused',
          ],
          code: {
            lang: 'text',
            source: `Browser (React SPA: access token in memory, refresh token in httpOnly cookie)
   |  HTTPS   static assets: CloudFront + S3     API: ALB directly (NOT behind CloudFront)
   v
ALB --> ECS Fargate (Express: helmet > pino-http > metrics > json(1mb) > cookies > CORS > rate-limit > routes > errorHandler)
          |                    |
          |                    +--> Redis: session:{id}, user:{id}:sessions, pwreset:/emailverify:, ratelimit:*
          +--> Postgres (Neon, external): users, accounts, workspaces, workspace_members, roles, projects, tasks`,
            caption: 'Gap noted in the source: comments in backend/src/app.ts say the API is behind CloudFront; the CloudFront Terraform module says it is not. The module is right.',
          },
        },
        {
          id: 'ax-sd-design-2',
          kind: 'mcq',
          bridge: 'You said Postgres. You started on Mongo.',
          interviewer: 'Why did you move from Mongo to Postgres, and what did the move cost?',
          options: [
            {
              text: 'Mongo cannot store tasks',
              why: 'It can; the reason is the shape of the data and the invariants.',
            },
            {
              text: 'Postgres is always faster',
              why: 'Not a justification and not generally true.',
            },
            {
              text: 'Because RDS is cheaper than Atlas',
              why: 'Production Postgres is Neon, not RDS, and cost was not the driver.',
            },
            {
              text: 'The domain is relational and Mongo was faking it with populate. Postgres gave foreign keys, composite unique indexes, cheap multi-table transactions and enums. The port silently lost three unique constraints and changed response shapes',
              why: 'Correct. Both halves matter: the gain and the cost, which led to the invariants checklist and the contract tests.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ax-sd-design-3',
          kind: 'open',
          bridge: 'And why not microservices or GraphQL?',
          interviewer: 'Why a modular monolith and REST? When would you split?',
          modelAnswer:
            "A handful of well-known endpoints per screen means no under- or over-fetching pain, so GraphQL would add a schema layer and caching complexity for no current gain. One team, one deploy cadence and one database means microservices would multiply operational surface.\n\nI'd split when a part has independent scaling or failure needs. The first candidate is email and notifications: an SQS queue and a worker as a second ECS service from the same image, not a separate system.\n\nTo make that easy, I'd protect one boundary now: keep side effects behind provider modules and keep services free of Express types, which is how the code is already organised. Then replacing an inline await sendEmail with enqueue is a local change.",
          keyPoints: [
            'Simplicity justified by team size and cadence',
            'First split: email worker on a queue',
            'Boundary to protect: providers behind modules, services free of Express',
          ],
        },
        {
          id: 'ax-sd-design-4',
          kind: 'open',
          bridge: 'Give me the pitch and the three hills you will die on.',
          interviewer: 'Give me the five-minute pitch, then the three decisions you would defend hardest.',
          modelAnswer:
            "AstriX is a Jira-lite: users belong to workspaces, workspaces have projects, projects have tasks, and a role per membership decides what you can do. The three decisions I'd defend hardest. One, real Postgres and Redis in the test suite instead of mocks, because the invariants I care about live in the datastores. Two, server-bound sessions with rotation and reuse detection, trading one cache lookup per request for immediate revocation. Three, failing fast on bad production config and gating deploys on tests and scans, because the cheapest bug is the one that can't reach production.\n\nWhere I'd be candid about weakness: one environment, no audit log, health checks that conflate liveness and readiness, and authorisation by convention in controllers.\n\nIf asked whether it's over-engineered for a task tracker: the application code is modest. The weight is in the security and operations posture, which responded to audit findings, not to scale.",
          keyPoints: [
            'Three defended decisions, each with its reason',
            'Four named weaknesses delivered by you, unprompted',
            'Never claims production traffic or scale; none is stated in the source',
          ],
        },
      ],
      takeaway:
        'Describe the system you actually built, with its trade-offs and its thin spots, and nobody can catch you out.',
    },
    {
      id: 'ax-sd-scale100x',
      title: 'Scale it 100x: what breaks first',
      level: 'deep',
      setup: 'The interviewer takes your design and says traffic will be a hundred times higher. They want a reasoned order of failure, not a list of buzzwords.',
      steps: [
        {
          id: 'ax-sd-scale100x-1',
          kind: 'open',
          interviewer: 'Scale it 100x. What breaks first and in what order do you fix it?',
          modelAnswer:
            "I'd reason from the request path. Every authenticated request does a Postgres select on the user and a Redis HGETALL for the session, in sequence, then a membership query, then the real work. What breaks first: one, the Postgres connection budget. Each task holds up to 15 connections and autoscaling allows up to four tasks, so 60 connections against a managed tier that may allow far fewer, and with no connection timeout, waiters queue forever. Two, bcrypt on login at cost 10 on half a vCPU. Three, the single-IP rate limit key shared by an office. Four, the task list: ILIKE with a leading wildcard can't use a btree.\n\nFix order: a pooler in front of Postgres, pool timeouts and statement_timeout, parallelise the user and session lookups, pg_trgm for search, caching for membership, then replicas.",
          keyPoints: [
            'Pool: 15 per task x max 4 tasks = 60 connections; no connectionTimeoutMillis (node-postgres default 0 = wait forever)',
            'bcrypt CPU, shared-IP limiter, ILIKE scan',
            'Order of fixes follows evidence, replicas last',
            'These are from reading the code; nothing was load-tested at that scale',
          ],
        },
        {
          id: 'ax-sd-scale100x-2',
          kind: 'code-fill',
          bridge: 'Make the pool config concrete.',
          interviewer: 'Fill in the pool settings that add the missing timeout, error handler and connection recycling.',
          lang: 'typescript',
          template: `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,
  min: config.PG_MIN_POOL_SIZE,
  connectionTimeoutMillis: ___,
  statement_timeout: 10_000,
  maxLifetimeSeconds: ___,
});

pool.on("___", (err) => logger.error({ err }, "idle pg client error"));`,
          blanks: [['5000', '5_000', '3000', '10000', '10_000', '2000'], ['60', '300', '600', '3600'], ['error']],
          explanation:
            'The node-postgres docs say connectionTimeoutMillis defaults to 0 (no timeout), maxLifetimeSeconds is disabled by default, and idle clients can emit error events that crash the process if no listener is attached. The repo sets only max and min. The numbers here are illustrative, to be tuned from the pool gauges.',
        },
        {
          id: 'ax-sd-scale100x-3',
          kind: 'open',
          bridge: 'Where would you cache, and how do you keep it right?',
          interviewer: 'Where would you cache first, and what is the invalidation story? What about stale permissions?',
          modelAnswer:
            "First the per-request identity check, then workspace membership and role, keyed by workspace and user with a 30 to 60 second TTL, deleted explicitly in changeMemberRole, removeMember and leaveWorkspace. Stale authorisation is not acceptable for removal, so I invalidate on write, and the TTL is only a backstop for a missed invalidation.\n\nThe cacheAside helper exists but nothing calls it, and as written it has no single-flight, so a hot key expiring sends every concurrent request to the database. I'd add jittered TTLs and per-key request coalescing.\n\nI wouldn't shard. Workspace is a natural tenant key, but for a team tool a primary with replicas and partitioning of tasks is plenty until I have numbers.",
          keyPoints: [
            'Cache membership/role with invalidate-on-write; TTL as backstop',
            'Stampede protection: jitter and coalescing',
            'cacheAside exists but is unused; do not claim a cache layer',
            'Keyset pagination for deep pages; drop exact count when large',
          ],
        },
        {
          id: 'ax-sd-scale100x-4',
          kind: 'mcq',
          bridge: 'One more on the scaling config.',
          interviewer: 'The ECS module has desired_count 2 but min_capacity 1, and the service ignores changes to desired_count. What is the risk?',
          options: [
            {
              text: 'None: autoscaling will keep two tasks',
              why: 'It only targets CPU 70 and memory 80; at low load it can scale in to the minimum.',
            },
            {
              text: 'After the scale-in cooldown autoscaling can reduce to one task, which is a single point of failure; the plan wants a minimum of 2 and it is not applied in the files read',
              why: 'Correct. The inconsistency is real in the module defaults, and a single crash can mean zero tasks briefly.',
            },
            {
              text: 'Terraform will fight autoscaling every plan',
              why: 'ignore_changes on desired_count exists precisely to prevent that fight.',
            },
            {
              text: 'The ALB will refuse to start',
              why: 'One healthy target is enough for an ALB.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Scale by walking the request path, naming limits with their arithmetic, and fixing in order of evidence.',
    },
    {
      id: 'ax-sd-authz-rebuild',
      title: 'The one decision you would rebuild',
      level: 'deep',
      setup: 'A curveball near the end of the design round.',
      steps: [
        {
          id: 'ax-sd-authz-rebuild-1',
          kind: 'open',
          interviewer: 'If you could rebuild one architectural decision, what would it be?',
          modelAnswer:
            "Authorisation. Right now it's a convention: each controller calls getMemberRoleInWorkspace and then roleGuard with a list of permissions. That's two sequential queries per request, repeated in every handler, and nothing structurally forces a new route to include it. A route that forgets roleGuard is open to any member.\n\nI'd move to a route-level middleware, requireWorkspacePermission, that resolves membership once, attaches it to the request, and fails closed if a route under the workspace path is registered without a declared permission. I'd also stop keeping permissions in two places: the roles.permissions column is seeded from the code map but never read for authorisation, so a database edit changes nothing, which is a trap for an operator.",
          keyPoints: [
            'Convention, not structure: validate, membership lookup, roleGuard, service',
            'Middleware that fails closed on undeclared routes',
            'Double source of truth: code map wins; DB column is decorative',
            'Mention the 401-for-non-member quirk lives in the same function',
          ],
          code: {
            lang: 'typescript',
            source: `const body = createTaskSchema.parse(req.body);
const projectId = projectIdSchema.parse(req.params.projectId);
const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);

const { role } = await getMemberRoleInWorkspace(userId, workspaceId);
roleGuard(role, [Permissions.CREATE_TASK]);`,
            caption: 'backend/src/controllers/task.controller.ts:22-37 (verified shape). Validate, then membership, then permission, then service.',
          },
        },
        {
          id: 'ax-sd-authz-rebuild-2',
          kind: 'code-bug',
          bridge: 'Show me what that convention fails to catch.',
          interviewer: 'A new endpoint was added in the same style. A MEMBER can call it and delete someone else’s task in the workspace. Which line?',
          code: {
            lang: 'typescript',
            source: `export const deleteTaskController = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
  const taskId = taskIdSchema.parse(req.params.taskId);

  await getMemberRoleInWorkspace(userId, workspaceId);

  await deleteTaskService(workspaceId, taskId);
  res.status(200).json({ message: "Task deleted successfully" });
});`,
            caption: 'Schematic. The real controller calls roleGuard(role, [Permissions.DELETE_TASK]).',
          },
          bugLines: [6],
          explanation:
            'The membership lookup result is discarded and roleGuard is never called, so any member, including a plain MEMBER who lacks DELETE_TASK, passes. The service correctly scopes the delete by workspace_id, so there is no cross-tenant leak, but the permission check is missing. This is the failure mode authorisation by convention allows.',
          fixedSource: `export const deleteTaskController = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
  const taskId = taskIdSchema.parse(req.params.taskId);

  const { role } = await getMemberRoleInWorkspace(userId, workspaceId);
  roleGuard(role, [Permissions.DELETE_TASK]);

  await deleteTaskService(workspaceId, taskId);
  res.status(200).json({ message: "Task deleted successfully" });
});`,
        },
        {
          id: 'ax-sd-authz-rebuild-3',
          kind: 'mcq',
          bridge: 'Which status should a non-member get?',
          interviewer: 'An outsider requests a workspace they do not belong to. The repo returns 401 and an e2e test pins that. What should it be?',
          options: [
            {
              text: '403 or 404: the identity is known but not allowed, and 404 avoids revealing that the resource exists',
              why: 'Correct. The code already uses 404 for sessions and out-of-workspace resources. The test pins an accident, so change code and test together.',
            },
            {
              text: '401, because they are not authorised',
              why: 'In HTTP, 401 means I do not know who you are. It also makes the client interceptor try a pointless token refresh.',
            },
            {
              text: '200 with an empty body',
              why: 'It hides authorisation failures and breaks clients.',
            },
            {
              text: '500',
              why: 'It is not a server fault.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-sd-authz-rebuild-4',
          kind: 'open',
          bridge: 'Anything you would not change?',
          interviewer: 'What would you keep exactly as it is?',
          modelAnswer:
            "The separation of app.ts from index.ts. app.ts is pure assembly through buildApp, and index.ts owns startup and shutdown. It made supertest end-to-end tests trivial, because the tests mount the app without a port, and it kept the lifecycle in one place: the fail-fast production config check, a SELECT 1 against the database before listen, and graceful SIGTERM handling with a ten second cap.\n\nOne debatable detail I'd flag: Redis isn't a startup gate, though auth and rate limiting need it on every request. The /health check does include Redis, so the ALB removes a task from rotation, but index.ts would happily listen. Consistency argues for gating both or neither.",
          keyPoints: [
            'buildApp vs listen: the enabling design for supertest',
            'Startup: fail-fast config, DB ping, then listen; graceful SIGTERM',
            'Admits the Redis inconsistency',
          ],
        },
      ],
      takeaway:
        'Rebuild the thing that relies on discipline and make the structure enforce it.',
    },
    {
      id: 'ax-sec-tokens-cookie',
      title: 'In-memory access token plus httpOnly refresh cookie',
      level: 'core',
      setup: 'A security round. The interviewer starts with the most common question about SPA auth.',
      steps: [
        {
          id: 'ax-sec-tokens-cookie-1',
          kind: 'open',
          interviewer: 'Why an in-memory access token plus an httpOnly refresh cookie? Why not localStorage, and what about CSRF?',
          modelAnswer:
            "The two threats pull in opposite directions. XSS reads anything JavaScript can read, so a token in localStorage is stolen by one injected script. An httpOnly cookie can't be read by script, but cookies are sent automatically, which creates CSRF exposure. So I split the credentials by what each can be abused for.\n\nThe access token lives only in a Zustand store in memory and is sent as an Authorization header, so CSRF can't use it. It lives 15 minutes. The refresh token is the long-lived credential, so it's httpOnly, Secure outside development, and SameSite Lax, and only one endpoint accepts it: POST /auth/refresh, which just returns a new access token. A forged cross-site request can't read that response because CORS only allows the configured origin.\n\nResidual risk: XSS can still use the app as the user in-page, and a reload loses the access token, so the client silently refreshes.",
          keyPoints: [
            'Credential split by abuse mode: XSS vs CSRF',
            'Refresh cookie only works on one endpoint; SameSite Lax withholds it on cross-site POST',
            'Names the residual XSS risk',
            'Access token 15 min, refresh 7 days, HS256, audience pinned',
          ],
        },
        {
          id: 'ax-sec-tokens-cookie-2',
          kind: 'mcq',
          bridge: 'Is Lax correct for your topology?',
          interviewer: 'The SPA is on CloudFront and the API is directly on the ALB. Is SameSite=Lax right?',
          options: [
            {
              text: 'Yes, always',
              why: 'It depends on whether the SPA origin and the API origin are the same site.',
            },
            {
              text: 'No, it must be None because of CORS',
              why: 'None; Secure would work but weakens the CSRF defence. CORS is a separate mechanism.',
            },
            {
              text: 'Only if they share a registrable domain. On different sites a Lax cookie is not sent on the cross-site XHR to /auth/refresh, so refresh would fail. I have not verified the live deployment',
              why: 'Correct, and it is the honest framing: an inference from code and infra, settled by a real-browser smoke test. Fix by putting both under one site or routing through the same origin.',
            },
            {
              text: 'SameSite does not affect XHR',
              why: 'It does affect cross-site fetch and XHR requests.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-sec-tokens-cookie-3',
          kind: 'open',
          bridge: 'Walk me through rotation and its failure modes.',
          interviewer: 'Explain refresh rotation and reuse detection as implemented. What are the failure modes?',
          modelAnswer:
            "Each login creates a session in Redis holding the SHA-256 of the current refresh token. The refresh JWT carries userId and sessionId. On refresh I verify the signature, load the session, then run the Lua script: if the stored hash equals the hash of the presented token, write the new hash and re-arm the 7 day TTL. If it differs, an older token was presented, so someone holds a copy and I delete the whole session. I hash at rest so a Redis read doesn't hand out a usable credential.\n\nFailure modes. False positives: two tabs share the cookie and only single-flight within a tab. And a network error after the server rotated but before the client stored the cookie leaves the client with the old token, which looks like reuse. The mitigation is a short grace window, which I haven't built.\n\nAccess tokens are also checked against the session on every request, so revocation is effectively immediate.",
          keyPoints: [
            'Hash at rest; rotate in place on the same sessionId',
            'reused => delete the session',
            'False positives: tabs and lost responses; grace window not built',
            'Every request checks user and session: one Postgres read plus one Redis read',
          ],
        },
        {
          id: 'ax-sec-tokens-cookie-4',
          kind: 'code-fill',
          bridge: 'Pin the details of the JWT.',
          interviewer: 'Fill in the verify options that prevent algorithm confusion and wrong-audience tokens.',
          lang: 'typescript',
          template: `jwt.verify(token, secret, {
  algorithms: ["___"],
  audience: ["___"],
});`,
          blanks: [['HS256'], ['user']],
          explanation:
            'Pinning algorithms to the single one you sign with means a token claiming a different alg, including none, fails verification. The jsonwebtoken docs show the algorithms option as the allow-list; if omitted the library picks defaults from the key type. The audience in this repo is user.',
        },
      ],
      takeaway:
        'Explain the credential split, then volunteer the SameSite topology question before they ask it.',
    },
    {
      id: 'ax-sec-takeover',
      title: 'Debug: OAuth pre-account takeover',
      level: 'deep',
      setup: 'The interviewer asks you to walk through the nastiest security bug you fixed.',
      steps: [
        {
          id: 'ax-sec-takeover-1',
          kind: 'open',
          interviewer: 'Walk me through the OAuth account-takeover bug you fixed.',
          modelAnswer:
            "It's called pre-account takeover. An attacker registers a password account with the victim's email. The app lets you register without proving ownership, and email verification is advisory. Later the victim clicks Sign in with Google using that address. The original code saw that the email existed and linked the Google identity to it. The victim thinks they own the account, but the attacker still has the password and any live sessions.\n\nI fixed it in layers. The earlier guard refuses to link when the provider doesn't assert a verified email. The new part covers the case where Google does verify but the local account was never verified: inside the same Postgres transaction I null the password hash and mark the email verified, and after the commit I revoke all sessions. The real owner proved control, so whoever held the unverified account loses both the credential and the sessions.\n\n[confirm: in the source the reclaim and its three integration tests were uncommitted. Say whether they have merged.]",
          keyPoints: [
            'The attacker keeps the password and sessions unless you clear them',
            'Password hash set null and isEmailVerified true inside one transaction',
            'Session revocation after commit because Redis is outside the Postgres transaction',
            'Related to the pre-hijacking research (Microsoft MSRC, USENIX 2022): it recommends proving control of both accounts and signing out other sessions; this repo instead wipes the unverified classic credential and sessions, a variant, not the same control',
          ],
          code: {
            lang: 'typescript',
            source: `if (!user.isEmailVerified) {
  const [reclaimed] = await tx
    .update(users)
    .set({ passwordHash: null, isEmailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  user = reclaimed;
  reclaimedUnverifiedAccount = true;
}`,
            caption: 'backend/src/services/auth.service.ts:237-250 (verified, uncommitted at the time of the source). Session purge happens after the transaction.',
          },
        },
        {
          id: 'ax-sec-takeover-2',
          kind: 'code-bug',
          bridge: 'Someone else wrote a variant of that. Review it.',
          interviewer: 'A colleague puts the session revocation inside the transaction "for atomicity". What is wrong?',
          code: {
            lang: 'typescript',
            source: `const user = await db.transaction(async (tx) => {
  const [reclaimed] = await tx.update(users).set({ passwordHash: null, isEmailVerified: true }).where(eq(users.id, existing.id)).returning();
  await invalidateAllSessionsForUser(existing.id);
  return reclaimed;
});`,
            caption: 'Schematic.',
          },
          bugLines: [3],
          explanation:
            'Redis is not part of the Postgres transaction. If the transaction later rolls back, you have already logged a legitimate user out for nothing. Revoke after the commit succeeds. The residual window (a crash between commit and revoke) is real; an airtight fix is a credentials version or password-changed-at value checked during session validation.',
          fixedSource: `const user = await db.transaction(async (tx) => {
  const [reclaimed] = await tx.update(users).set({ passwordHash: null, isEmailVerified: true }).where(eq(users.id, existing.id)).returning();
  return reclaimed;
});
await invalidateAllSessionsForUser(existing.id);`,
        },
        {
          id: 'ax-sec-takeover-3',
          kind: 'mcq',
          bridge: 'Is the OAuth flow itself sound?',
          interviewer: 'What is true about the OAuth implementation in this repo?',
          options: [
            {
              text: 'It uses PKCE and the implicit flow',
              why: 'It does neither; it is the manual authorisation-code flow with the code exchanged server-side.',
            },
            {
              text: 'It trusts any email Google returns',
              why: 'It only auto-links when the provider asserts email_verified.',
            },
            {
              text: 'The redirect target comes from a query parameter',
              why: 'The post-login redirect is built from the configured frontend origin plus the user workspace id, so it is not user-controlled.',
            },
            {
              text: 'It uses a random state in a 10-minute httpOnly cookie compared with the query parameter, exchanges the code server-side with the client secret, has no PKCE, and has no MFA',
              why: 'Correct. PKCE matters less for a confidential server-side client but is the current recommendation for all clients. Say it before they do.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ax-sec-takeover-4',
          kind: 'open',
          bridge: 'What if the identity provider lies?',
          interviewer: 'What about the opposite risk, and how would you make the revocation airtight?',
          modelAnswer:
            "The opposite risk is trusting the identity provider's verified-email claim. That's the IdP trust assumption: I accept Google's email_verified and never auto-link on an unverified claim.\n\nFor airtight revocation I'd add a credentials version, or a password-changed-at timestamp, on the user, put it in the session at creation, and compare it on each request. Then revocation becomes a Postgres write that is atomic with the credential change, and there's no window between commit and the Redis cleanup. The cost is one extra field read per request, which I already pay the user lookup for.\n\nI'd also add MFA and notify the user when a new identity is linked, as the pre-hijacking research suggests.",
          keyPoints: [
            'Trusts IdP email_verified only; no auto-link on unverified claims',
            'Credentials version in the session closes the commit-to-revoke window',
            'Defence in depth: MFA, link notification (MSRC pre-hijacking guidance)',
          ],
        },
      ],
      takeaway:
        'Explain the attack as a story, the fix as an ordering decision, and the remaining window as a known edge.',
    },
    {
      id: 'ax-sec-logs',
      title: 'Debug: tokens in the logs',
      level: 'core',
      setup: 'A code review story: secrets were leaking to log storage. The interviewer wants the finding, the fix and the proof.',
      steps: [
        {
          id: 'ax-sec-logs-1',
          kind: 'open',
          interviewer: 'Tell me about a security issue you found and fixed.',
          modelAnswer:
            "In review I found two leaks. pino-http logged request and response headers by default, so Authorization, Cookie and Set-Cookie went to CloudWatch. And the email provider's fallback path logged full reset and verification URLs, which contain live single-use tokens. Anyone with log read access could replay a session or reset a password.\n\nI added pino redact paths for the three headers, changed the fallback to log the recipient but never the link, and, because the request id is echoed into every log line, validated x-request-id against a safe pattern and generated a UUID otherwise, which closes log-line forging.\n\nEach has a test. The logger test writes to an in-memory sink and asserts the secret substring is absent. The request-id test includes an input with an embedded newline and JSON. Remaining exposure: anything a developer adds to a log call later, such as a request body.",
          keyPoints: [
            'Two leaks: default header serialisers and logged reset URLs',
            'Third fix: validate x-request-id (log forging)',
            'Tests assert the observable output, not the configuration',
            'Commit ff3611f; tokens already logged expire (reset 30 min, sessions 7 days) and sessions can be revoked',
          ],
        },
        {
          id: 'ax-sec-logs-2',
          kind: 'code-bug',
          bridge: 'Check the redact paths.',
          interviewer: 'One of these redact paths silently does nothing. Which line, and why?',
          code: {
            lang: 'typescript',
            source: `const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers.set-cookie",
];`,
            caption: 'Schematic of the REDACT_PATHS in src/utils/logger.ts.',
          },
          bugLines: [4],
          explanation:
            'A hyphen is not valid in a dotted redaction path. The pino redaction docs say paths with hyphens need bracket notation, so it must be res.headers["set-cookie"]. Without that, the Set-Cookie header (which carries the refresh token) would still be logged, or the path would be rejected. Incoming header names are lowercased by Node, so lowercase paths are right.',
          fixedSource: `const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];`,
        },
        {
          id: 'ax-sec-logs-3',
          kind: 'mcq',
          bridge: 'How do you prove it stays fixed?',
          interviewer: 'Why test the logger by capturing real output in a Writable instead of mocking pino?',
          options: [
            {
              text: 'Mocking pino is impossible',
              why: 'It can be mocked. The point is what the test then proves.',
            },
            {
              text: 'The sink asserts the observable result (what would reach CloudWatch), so it survives refactors of how redaction is configured',
              why: 'Correct. It is a fake with real behaviour, not an interaction mock.',
            },
            {
              text: 'It is faster',
              why: 'Speed is not the reason.',
            },
            {
              text: 'Because pino has no tests',
              why: 'Irrelevant.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ax-sec-logs-4',
          kind: 'open',
          bridge: 'Is redaction enough, and what about the other secrets?',
          interviewer: 'Is redaction enough? And how do you handle secrets overall?',
          modelAnswer:
            "Redaction is a safety net. The better control is not logging sensitive data at all, plus short log retention and least-privilege access to the log group.\n\nOverall: runtime secrets are never in the image or in Terraform environment blocks. Terraform writes SSM SecureString parameters under a customer-managed KMS key and the task definition references them. For the two secrets that must be set out of band, Terraform creates the parameter with CHANGE_ME so real values never touch tfstate, and the production config check treats CHANGE_ME as unset, so the app can't boot with it. In code: error responses hide messages in production, and the password hash is stripped from responses. CI runs gitleaks.\n\nThe repo history also had a leaked key. Deleting a file doesn't remove it from history, so the answer is rotate first. I can't confirm from the repo that rotation happened.",
          keyPoints: [
            'Do not log the data; redaction is the net',
            'SSM SecureString + KMS; CHANGE_ME placeholder keeps secrets out of tfstate',
            'Leaked-key lesson: rotate, then optionally purge history',
            '[confirm: whether the leaked ALB key was rotated and the gitleaks action has its licence on a private repo]',
          ],
        },
      ],
      takeaway:
        'Tie each fix to a test that captures the real output, and say what remains exposed.',
    },
    {
      id: 'ax-rel-redis-down',
      title: 'Debug: Redis goes down and the health check makes it worse',
      level: 'deep',
      setup: 'A reliability round. The interviewer says Redis is unreachable and asks you to narrate exactly what happens.',
      steps: [
        {
          id: 'ax-rel-redis-down-1',
          kind: 'open',
          interviewer: 'Redis goes down. Walk me through exactly what happens and what you would change.',
          modelAnswer:
            "Redis is on the critical path of every request, so the API goes down with it, noisily. The first middleware that touches Redis is the global rate limiter. express-rate-limit with a Redis store blocks traffic when the store is unavailable by default, its passOnStoreError option is false, so the request returns a 500. Even with the limiter bypassed, authenticate needs the session hash, and login creates its session in Redis. ioredis retries each command up to three times, so requests get slow before they fail.\n\nNow the nasty part. /health pings Redis and returns 503, and the same path is the ECS container health check, running every 30 seconds with three retries. After roughly 90 seconds ECS marks the container unhealthy and replaces it. The new tasks can't reach Redis either, so a Redis outage becomes task churn across the fleet.",
          keyPoints: [
            'Fails closed: limiter default blocks on store error (express-rate-limit docs)',
            'Session check needs Redis too; login creates the session in Redis',
            'The container check shares /health with the ALB: liveness conflated with readiness',
            'Order of arithmetic: 30 s interval x 3 retries is about 90 s',
          ],
        },
        {
          id: 'ax-rel-redis-down-2',
          kind: 'mcq',
          bridge: 'What does the ALB do when every target is unhealthy?',
          interviewer: 'If every ALB target is unhealthy at once, what does the load balancer do?',
          options: [
            {
              text: 'Returns 503 to all clients',
              why: 'That is what many people assume, but it is not what an ALB does.',
            },
            {
              text: 'Drains traffic to the other region',
              why: 'There is no second region here.',
            },
            {
              text: 'Fails open: it routes requests to all targets regardless of health',
              why: 'Correct, per the AWS ALB documentation. Clients keep hitting tasks that return 5xx, so the alarms on unhealthy hosts and target 5xx are what notice.',
            },
            {
              text: 'Restarts the tasks',
              why: 'The ECS service scheduler replaces tasks; the ALB does not.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-rel-redis-down-3',
          kind: 'code-fill',
          bridge: 'Fix the health design.',
          interviewer: 'Fill in the split health endpoints: liveness for the container check, readiness for the ALB.',
          lang: 'typescript',
          template: `app.get("/health/___", (_req, res) => res.status(200).json({ status: "OK" }));

app.get("/health/___", async (_req, res) => {
  const [pg, redis] = await Promise.allSettled([db.execute("SELECT 1"), redisClient.ping()]);
  const ok = pg.status === "fulfilled" && redis.status === "fulfilled";
  res.status(ok ? 200 : 503).json({ status: ok ? "OK" : "DEGRADED" });
});`,
          blanks: [['live', 'liveness'], ['ready', 'readiness']],
          explanation:
            'Liveness asks whether the orchestrator should kill me, readiness asks whether the load balancer should send me traffic. A dependency-aware liveness check makes the orchestrator kill every instance when a shared dependency fails, which cannot fix the dependency. This is plan item 12 and is not implemented in the source; the snippet is schematic. A real version should also add its own timeout so a hung database does not hang the probe.',
        },
        {
          id: 'ax-rel-redis-down-4',
          kind: 'open',
          bridge: 'Should the limiter fail open or closed?',
          interviewer: 'Is failing closed on rate limits right, and how would you test your fix?',
          modelAnswer:
            "It depends on the limiter. For login and refresh, yes: if I can't count attempts I shouldn't allow unlimited password guessing. For the general API limiter, failing open is a reasonable availability choice, so I'd set passOnStoreError true there, and make it a per-limiter decision.\n\nTo test it, I'd use testcontainers: start the stack, stop the Redis container mid-test, assert /health/ready is 503 while /health/live is 200, assert login returns an error, then restart Redis and assert recovery without restarting the process, since ioredis reconnects.\n\nOne more consequence worth saying: with async replication, a Redis failover can lose the latest write, a rotated refresh hash could revert, and the next refresh looks like reuse. Users would log in again, which is the safe direction.",
          keyPoints: [
            'Per-limiter fail policy: auth closed, general open',
            'Test: stop container, assert 503/200 split, recover without restart',
            'Failover can revert a rotation: reuse false positive, safe direction',
          ],
        },
      ],
      takeaway:
        'Walk the failure from the first touching middleware to the orchestrator, and spot where a safety mechanism amplifies the outage.',
    },
    {
      id: 'ax-rel-pg-pool',
      title: 'Postgres fails over or Neon suspends: what happens',
      level: 'deep',
      setup: 'The interviewer moves from Redis to the system of record and asks about the connection layer.',
      steps: [
        {
          id: 'ax-rel-pg-pool-1',
          kind: 'open',
          interviewer: 'Postgres fails over, or Neon suspends and resets connections. What happens to your API?',
          modelAnswer:
            "There are two gaps. At boot the app pings the database before listening and exits if it can't, so tasks crash-loop until the database returns. That's acceptable, because ECS keeps retrying.\n\nAt runtime, idle clients in a node-postgres pool can emit errors when the backend restarts or the network partitions. The node-postgres docs say to attach a pool error listener, because without one the emitted error event can crash the process. My db/client.ts creates the pool with only max and min, no listener. So a failover can crash tasks, and if both hit it at once there are briefly zero healthy targets.\n\nI'd add the listener, set connectionTimeoutMillis and a statement_timeout, enable maxLifetimeSeconds so connections recycle, and retry idempotent reads. Writes need idempotency before they can be retried.",
          keyPoints: [
            'Boot: SELECT 1 then exit; ECS retries',
            'Runtime: no pool error listener; docs warn it can crash the process',
            'connectionTimeoutMillis default 0 (wait forever); maxLifetimeSeconds disabled by default',
            'Not yet implemented in the source (plan item 13)',
          ],
          code: {
            lang: 'typescript',
            source: `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,
  min: config.PG_MIN_POOL_SIZE,
});

export const db = drizzle(pool, { schema });`,
            caption: 'backend/src/db/client.ts (verified: no pool.on("error"), no timeouts).',
          },
        },
        {
          id: 'ax-rel-pg-pool-2',
          kind: 'code-bug',
          bridge: 'Find the missing piece in a hardened-looking version.',
          interviewer: 'A teammate says they "hardened" the pool. It still can take the process down on an idle-connection reset. What is missing, and on which line would you add it?',
          code: {
            lang: 'typescript',
            source: `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
export const db = drizzle(pool, { schema });`,
            caption: 'Schematic. Timeouts are set, but one thing is not.',
          },
          bugLines: [7],
          explanation:
            'There is no pool.on("error", ...) listener. Per the node-postgres docs, idle clients emit error events when the backend goes away and an unhandled error event can crash the process. Add the listener right after creating the pool (before line 7 is fine); the pool discards the dead client by itself.',
          fixedSource: `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
pool.on("error", (err) => logger.error({ err }, "idle pg client error"));
export const db = drizzle(pool, { schema });`,
        },
        {
          id: 'ax-rel-pg-pool-3',
          kind: 'mcq',
          bridge: 'What are your recovery numbers?',
          interviewer: 'What are your RPO and RTO for Postgres?',
          options: [
            {
              text: 'Not defined in the repo; the roadmap says backup and DR are undecided and there is no restore runbook. The first action is to decide, document and rehearse a point-in-time restore',
              why: 'Correct and credible. Redis loss is acceptable by design because it holds only TTL-shaped data.',
            },
            {
              text: 'RPO of 5 minutes and RTO of 1 hour, standard for Neon',
              why: 'Do not invent numbers. They are not defined in the repo and depend on a plan not verified.',
            },
            {
              text: 'Zero data loss, instant recovery, because it is multi-AZ',
              why: 'Multi-AZ describes the ECS tasks. The database is external and its resilience is whatever the Neon plan gives.',
            },
            {
              text: 'Not applicable to a managed database',
              why: 'Managed does not mean undefined; you still own the recovery objectives.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-rel-pg-pool-4',
          kind: 'open',
          bridge: 'And the transactions during the failover?',
          interviewer: 'How do your transactions behave in a failover, and which multi-write paths are not protected?',
          modelAnswer:
            "An in-flight transaction is lost with its connection. The client gets an error and nothing partial commits, which is the point of wrapping registration and the OAuth link in a transaction.\n\nBut removeMemberFromWorkspaceService isn't transactional: deleting the membership, unassigning tasks and updating currentWorkspaceId are separate statements, so a failure midway leaves membership deleted with tasks still assigned, or a current workspace pointer to a workspace they left. I'd wrap it in one transaction.\n\nAlso the registration test only covers the happy path. I'd force the third insert to fail, for example by deleting the OWNER role first, and assert no users row remains.",
          keyPoints: [
            'Transactions give all-or-nothing on a lost connection',
            'removeMember is multi-statement and not transactional: a code gap',
            'Atomicity is untested: no forced mid-transaction failure test',
          ],
        },
      ],
      takeaway:
        'Name the connection-layer gaps yourself, with the doc that justifies the fix, and say none of it is in the code yet.',
    },
    {
      id: 'ax-rel-bad-deploy',
      title: 'A bad deploy and a bad migration',
      level: 'deep',
      setup: 'The interviewer asks how a release can go wrong and how you get back.',
      steps: [
        {
          id: 'ax-rel-bad-deploy-1',
          kind: 'open',
          interviewer: 'A bad deploy goes out. How do you detect it and get back?',
          modelAnswer:
            "The pipeline has layers. Before deploy: lint, tests with the coverage gate, an image scan, and a migration task that must exit zero. During rollout: an ECS rolling update with 100 percent minimum healthy and 200 percent maximum, so new tasks start beside old ones, plus the deployment circuit breaker with rollback, which reverts automatically if new tasks can't become healthy. After: the workflow waits for services-stable.\n\nA logic bug that passes health checks isn't detected automatically. I only have alarms on target 5xx and unhealthy hosts, so a human notices. Recovery is the rollback workflow, a manual dispatch gated behind the production environment, which takes a commit SHA and redeploys.\n\nTwo caveats: the task definition runs latest, so rollback re-points it, and schema changes aren't rolled back by an app rollback, so migrations must be backward compatible.",
          keyPoints: [
            'Layers: pre-deploy gates, rolling update, circuit breaker, services-stable',
            'Gap: no post-deploy smoke test, no SLO alarm',
            'Rollback is a manual workflow with a SHA input',
            'Migrations are forward-only; expand and contract is by convention only',
          ],
        },
        {
          id: 'ax-rel-bad-deploy-2',
          kind: 'code-bug',
          bridge: 'Say the migration was the problem. Review it.',
          interviewer: 'This migration is meant to restore a unique constraint on production data that may already contain duplicates. What is wrong on line 1?',
          code: {
            lang: 'sql',
            source: `CREATE UNIQUE INDEX tasks_task_code_idx ON tasks (task_code);`,
            caption: 'Schematic. The real migration is 0003_restore_unique_constraints.sql, which dedupes first (open it before quoting its statements).',
          },
          bugLines: [1],
          explanation:
            'Building a unique index over existing duplicates fails, which aborts the deploy halfway. The dedupe has to come first: keep the oldest row value and make later duplicates distinct, then create the index. Also, a plain CREATE UNIQUE INDEX blocks writes on the table while it builds; CONCURRENTLY avoids that but cannot run inside a transaction block and can leave an INVALID index if it fails (PostgreSQL docs), so it needs its own migration mode.',
          fixedSource: `UPDATE tasks t
SET task_code = t.task_code || '-' || left(t.id::text, 8)
FROM (
  SELECT id, row_number() OVER (PARTITION BY task_code ORDER BY created_at) AS rn
  FROM tasks
) d
WHERE t.id = d.id AND d.rn > 1;

CREATE UNIQUE INDEX tasks_task_code_idx ON tasks (task_code);`,
        },
        {
          id: 'ax-rel-bad-deploy-3',
          kind: 'mcq',
          bridge: 'Why does ordering matter on a rolling deploy?',
          interviewer: 'Migrations run as a one-off task before the service update. What does that imply for old tasks?',
          options: [
            {
              text: 'Old tasks stop immediately, so nothing can break',
              why: 'With 100 percent minimum healthy, old tasks keep serving while new ones start.',
            },
            {
              text: 'Old tasks run against the new schema during the rollout, so every migration must be backward compatible: additive first, destructive later',
              why: 'Correct. Nothing in the pipeline enforces it mechanically. A linter for unsafe DDL (the source suggests squawk) would help. [confirm: the tool name before recommending it].',
            },
            {
              text: 'Nothing; Drizzle migrations are reversible by default',
              why: 'They are forward-only here; there is no automatic down migration.',
            },
            {
              text: 'The migration only runs if the new image is unhealthy',
              why: 'It runs before the rollout and a non-zero exit stops the workflow.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ax-rel-bad-deploy-4',
          kind: 'open',
          bridge: 'Do a rename without downtime.',
          interviewer: 'How would you do a zero-downtime column rename on tasks?',
          modelAnswer:
            "Expand and contract over several releases. Release one: add the new nullable column, deploy code that writes both and reads the new one with a fallback to the old, and backfill existing rows in batches in a separate job so no long lock is taken. Release two: read only the new column, still writing both, verified with the contract and integration tests. Release three: stop writing the old column, and drop it in a later migration.\n\nEach step is compatible with the previous release, so a circuit-breaker rollback never meets a schema it can't handle. Index builds on a big table would use CREATE INDEX CONCURRENTLY, which can't run in a transaction block and can leave an invalid index on failure, so it's a deliberate special case.\n\nWhat's missing is a check that a migration is backward compatible; today it's manual discipline.",
          keyPoints: [
            'Three releases: expand, switch reads, contract',
            'Backfill in batches, not in the migration',
            'CONCURRENTLY: not in a transaction block; failure leaves an INVALID index (docs)',
            'Honest gap: no mechanical compatibility check',
          ],
        },
      ],
      takeaway:
        'Describe detection, rollback and schema compatibility as separate problems; each has a different tool.',
    },
    {
      id: 'ax-perf-cost',
      title: 'Where it is slow, what it costs, and how it stays consistent',
      level: 'core',
      setup: 'A three-part performance, cost and consistency round. The interviewer wants evidence-first answers.',
      steps: [
        {
          id: 'ax-perf-cost-1',
          kind: 'open',
          interviewer: 'Where is this app slow, and how would you prove it before changing anything?',
          modelAnswer:
            "I'd measure first. From reading the request path: every authenticated request does a Postgres select on the user, then a Redis HGETALL for the session, awaited one after the other. The controller then does two more sequential Postgres queries for membership. So an ordinary read is about four round trips before it does the real work, two of them to a remote Neon host. The task list adds a second count query, left joins, and ILIKE with a leading wildcard that can't use a btree. Login is dominated by bcrypt at cost 10.\n\nTo prove it I'd use the route-level latency histogram, the pool-waiting gauge and event-loop lag, then EXPLAIN ANALYZE on the suspect queries. A script for that exists. The fixes are queued, not done: parallel lookups, merged membership checks, rows and count in Promise.all, and a pg_trgm index.",
          keyPoints: [
            'Evidence plan: histogram by route, pg_pool_waiting_count, event-loop lag, EXPLAIN ANALYZE',
            'Round trips per request: user, session, workspace, membership, then the work',
            'Fixes are plan items 13 and 14: none applied in the source tree',
            'Do not quote latency numbers: none were measured',
          ],
        },
        {
          id: 'ax-perf-cost-2',
          kind: 'mcq',
          bridge: 'Why is that search slow?',
          interviewer: 'Why does ILIKE with a leading percent sign not use the composite btree index, and what would help?',
          options: [
            {
              text: 'ILIKE is not supported by indexes at all',
              why: 'Specialised indexes support it; it is the leading wildcard that defeats a btree.',
            },
            {
              text: 'Because the column is an enum',
              why: 'Title is text; enums are for status and priority.',
            },
            {
              text: 'Because of the pool size',
              why: 'The pool size affects concurrency, not index choice.',
            },
            {
              text: 'A btree is ordered by prefix; a leading wildcard has no prefix to seek. A pg_trgm trigram GIN index makes it index-assisted, and workspace_id narrows the rows first',
              why: 'Correct. Also escape the percent and underscore characters in user input: they are wildcards, a correctness issue, not injection, since the keyword is bound as a parameter.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ax-perf-cost-3',
          kind: 'open',
          bridge: 'What does it cost?',
          interviewer: 'What does this cost to run, and what would you cut or spend on?',
          modelAnswer:
            "I can reason from the Terraform defaults, not from a bill, because the repo has no cost report. The fixed costs are the NAT Gateway, which the repo's own comment puts at about 32 dollars a month plus data, the ALB, and Fargate tasks at half a vCPU and 1 GB with a desired count of two. Postgres is Neon and Redis is external, so they're not in this Terraform. The guardrail is an AWS Budget alerting at 80 percent forecast and 100 percent actual.\n\nLevers already present: single NAT, a Fargate Spot weight variable, log retention, and ECR lifecycle variables. What I wouldn't cut: the second AZ for tasks and the health checks, because availability is what's being bought. The likely waste is the NAT for a workload whose outbound targets are Neon, Redis, Resend and Google, but public-subnet tasks are a security trade I'd defer.",
          keyPoints: [
            'Estimates from defaults, explicitly not a bill',
            'Cost guardrails: Budget alerts, max_capacity 4, log retention',
            'Single NAT trades cost for a single-AZ egress dependency',
            'Do not state a monthly total',
          ],
        },
        {
          id: 'ax-perf-cost-4',
          kind: 'open',
          bridge: 'Now keep two stores consistent.',
          interviewer: 'How do you keep Postgres and Redis consistent, and what isolation level are you on?',
          modelAnswer:
            "I avoid distributed transactions by giving each datum one owner and ordering side effects. Postgres owns durable entities; Redis owns TTL-shaped state. When one operation touches both, Postgres commits first and the Redis effect runs after, and it's either idempotent or safe to lose. Registration creates user, account, workspace and membership in one transaction, then sends the verification email after commit inside a try and catch. The OAuth reclaim revokes sessions after commit.\n\nWithin one store I use that store's primitive: GETDEL, a Lua script, MULTI, and a unique index for join-once. The isolation level is the Postgres default, read committed, and the join race is handled by the unique index rather than a stricter level.\n\nThe documented hole: a crash between commit and session revocation leaves stale sessions until their TTL.",
          keyPoints: [
            'One owner per datum; commit Postgres first, Redis effects after',
            'Atomic primitives per store; unique index for check-then-insert races',
            'Isolation: read committed (Postgres default)',
            'Known window: crash between commit and revoke',
          ],
        },
        {
          id: 'ax-perf-cost-5',
          kind: 'oneword',
          bridge: 'Quick one to close.',
          interviewer: 'Which Postgres isolation level does the code run at, given that it never sets one?',
          accepted: ['read committed', 'readcommitted', 'read-committed'],
          explanation:
            'READ COMMITTED: each statement sees data committed before it started. Check-then-act without a constraint can race under it, which is why the unique index, not a pre-check, is the real guard.',
        },
      ],
      takeaway:
        'Evidence first on performance, defaults-based honesty on cost, and ordering plus primitives on consistency.',
    },
    {
      id: 'ax-cons-unique-violation',
      title: 'Debug: the unique-violation handler that may never fire',
      level: 'deep',
      setup:
        'You claim the join-workspace race is handled by catching Postgres error 23505. The interviewer asks how you know the catch can ever match. This chain is an inference from the library source and docs, not something you ran.',
      steps: [
        {
          id: 'ax-cons-unique-violation-1',
          kind: 'open',
          interviewer: 'You say a concurrent double join is safe because you catch the unique violation. Show me, and tell me how you know that catch actually matches.',
          modelAnswer:
            "The design is right: a unique index on workspace and user is the real guard, and the service catches the unique violation and returns a friendly 400. But I want to check the catch itself. The code reads a code property off the thrown error and compares it to 23505. In Drizzle 0.44 and later, driver errors are wrapped in a DrizzleQueryError, and the original Postgres error sits on its cause property. The repo is on 0.45.2, and I read the installed errors module: the wrapper has query, params and cause, but no code.\n\nSo as written the check may be reading the wrong object, and the lost-race branch would rethrow a generic error that surfaces as a 500. I haven't run it. I'd confirm by running the concurrent-join test several times, and fix by looking at cause first.\n\n[confirm: run the member integration test and note the result before saying anything stronger.]",
          keyPoints: [
            'Unique index is the guard; the catch is the user-facing nicety',
            'Drizzle wraps driver errors in DrizzleQueryError since 0.44.0; original error is on .cause (Drizzle changelog and source)',
            'Verified in the installed 0.45.2 errors module: no code on the wrapper',
            'Not run: say it is an inference and how you would confirm it',
            'Same pattern is flagged for register: the loser gets an opaque 500',
          ],
          code: {
            lang: 'typescript',
            source: `try {
  await db.insert(workspaceMembers).values({ userId, workspaceId: workspace.id, roleId: role.id });
} catch (error) {
  const code = (error as { code?: string } | undefined)?.code;
  if (code === "23505") {
    throw new BadRequestException("You are already a member of this workspace");
  }
  throw error;
}`,
            caption: 'backend/src/services/member.service.ts:50-60 (verified). The code is read from the thrown error itself, not from error.cause.',
          },
        },
        {
          id: 'ax-cons-unique-violation-2',
          kind: 'code-bug',
          bridge: 'So where exactly does it go wrong?',
          interviewer: 'Which line reads from the wrong object given what you just described?',
          code: {
            lang: 'typescript',
            source: `try {
  await db.insert(workspaceMembers).values({ userId, workspaceId, roleId });
} catch (error) {
  const code = (error as { code?: string } | undefined)?.code;
  if (code === "23505") throw new BadRequestException("Already a member");
  throw error;
}`,
            caption: 'Condensed from member.service.ts.',
          },
          bugLines: [4],
          explanation:
            'With Drizzle 0.44+ the thrown value is a DrizzleQueryError whose cause is the node-postgres error carrying code 23505. Reading .code on the wrapper yields undefined. Read the cause first, with the old shape as a fallback.',
          fixedSource: `try {
  await db.insert(workspaceMembers).values({ userId, workspaceId, roleId });
} catch (error) {
  const e = error as { code?: string; cause?: { code?: string } } | undefined;
  const code = e?.cause?.code ?? e?.code;
  if (code === "23505") throw new BadRequestException("Already a member");
  throw error;
}`,
        },
        {
          id: 'ax-cons-unique-violation-3',
          kind: 'mcq',
          bridge: 'There is a test for this branch though.',
          interviewer: 'The repo has an integration test named for exercising the 23505 branch with two concurrent joins. It asserts one fulfilled and one BadRequestException. What does that tell you?',
          options: [
            {
              text: 'The branch is proven correct',
              why: 'Only if the second call actually reached the insert and failed there. It may instead have hit the earlier select that throws the same exception.',
            },
            {
              text: 'It proves nothing about concurrency at all',
              why: 'Too strong: it does prove the final state has exactly one membership row, which the unique index guarantees.',
            },
            {
              text: 'It cannot distinguish whether the second call lost the race at the insert or was stopped by the earlier already-a-member select, so it may not exercise the catch, and its outcome depends on timing',
              why: 'Correct. A branch-targeting test needs a deterministic way to force the insert path, for example calling the insert directly or pausing between select and insert. Also run it repeatedly to see if it is flaky.',
            },
            {
              text: 'It proves Drizzle does not wrap errors',
              why: 'The opposite is documented; this test does not establish that.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ax-cons-unique-violation-4',
          kind: 'open',
          bridge: 'What do you do now, practically?',
          interviewer: 'Walk me through how you would settle this and fix it, in the order you would do it.',
          modelAnswer:
            "First reproduce, don't guess. Run the concurrent join test in a loop and add a temporary log of the caught error's shape, so I see whether it's a DrizzleQueryError and where the 23505 lives. If it's wrapped, write the failing test first: force the insert path directly so it can't be satisfied by the earlier select, and assert a 400 rather than a 500.\n\nThen the smallest fix, reading the code from cause with a fallback, and the same for the register race on the email unique index. I'd put it in one small helper, isUniqueViolation, so every service uses the same check, rather than repeating the cast.\n\nAnd I'd say plainly in the pull request that the data was never at risk: the unique index kept one row. What was wrong was the error the loser saw.",
          keyPoints: [
            'Reproduce first; failing test before the fix',
            'One helper (isUniqueViolation) reading error.cause?.code, used everywhere',
            'Impact framing: integrity was safe, only the response status was wrong',
            '[confirm: result of your own run before presenting this as a confirmed bug]',
          ],
        },
      ],
      takeaway:
        'Check that the guard actually matches the thrown shape of the library version you ship. Say what is inferred and what you ran.',
    },
    {
      id: 'ax-prod-constraints',
      title: 'Debug: the unique constraints that vanished in the port',
      level: 'core',
      setup: 'A production-readiness story. The interviewer asks which single fix mattered most.',
      steps: [
        {
          id: 'ax-prod-constraints-1',
          kind: 'open',
          interviewer: 'What was the most important single fix on that branch and why?',
          modelAnswer:
            "The restored unique constraints. It's unglamorous, but it was already corrupting data. The Drizzle port had dropped UNIQUE on invite_code, task_code and the provider pair. Task codes were three hex characters, so with enough tasks duplicates were being stored silently, and a Google identity could be linked twice.\n\nI restored the constraints in the schema, widened the codes to 128 bit invite codes and 48 bit task codes, lowercased emails, added the missing foreign key and hot-path indexes, and wrote migration 0003 to deduplicate existing rows first, because creating a unique index over duplicates fails mid-deploy. I rank it first because a leak needs an attacker, while silent integrity loss needs nobody.\n\nThe lesson: port invariants, not just tables.",
          keyPoints: [
            'Three constraints lost: invite_code, task_code, (provider, provider_id)',
            'Dedupe before the index, otherwise the deploy fails halfway',
            'Commit 57d744a; the code comment estimates 50 percent collision odds only around 16 million tasks at 48 bits',
            'Gap: no retry on a task code collision; it would surface as an error',
          ],
        },
        {
          id: 'ax-prod-constraints-2',
          kind: 'code-fill',
          bridge: 'Show me the codes.',
          interviewer: 'Fill in how an invite code with 128 bits of entropy is generated.',
          lang: 'typescript',
          template: `import { randomBytes } from "crypto";

export const generateInviteCode = (): string => randomBytes(___).toString("___");`,
          blanks: [['16'], ['hex']],
          explanation:
            '16 random bytes are 128 bits, and hex-encoding gives a 32-character string. This matches the commit description. Invite codes grant membership, so they need to be unguessable.',
        },
        {
          id: 'ax-prod-constraints-3',
          kind: 'mcq',
          bridge: 'How would you have caught it earlier?',
          interviewer: 'What would have caught the lost constraints at port time?',
          options: [
            {
              text: 'An invariants checklist from the old models (every unique, index, foreign key) diffed against the new schema, plus tests that insert a duplicate and expect failure',
              why: 'Correct. A real database in the test suite makes the duplicate-insert assertion possible.',
            },
            {
              text: 'The schema drift check in CI',
              why: 'It compares schema.ts with the committed migrations, not the old model with the new one. It was added later and would not have noticed.',
            },
            {
              text: 'A higher coverage threshold',
              why: 'Coverage does not detect a missing constraint.',
            },
            {
              text: 'A mock-based unit test',
              why: 'Mocks hide exactly this class of problem.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-prod-constraints-4',
          kind: 'open',
          bridge: 'What would you do differently on that branch?',
          interviewer: 'What would you do differently if you ran this branch again?',
          modelAnswer:
            "Three things. First, write the contract test with the port, not after the bug; the cost was weeks of a broken login redirect that every test blessed. Second, land the authorisation matrix and degraded-dependency tests together with the early security items, because those tests are what let you change auth code confidently, and I changed auth code leaning on the integration tests alone. Third, keep the progress file current per item instead of letting the true state live only in git.\n\nI'd also split the branch into separate pull requests, infrastructure and deploy gating, security fixes, contract and client, and dependency bumps, because a lockfile diff hides risk in a review.\n\nAnd on status: the OAuth reclaim and the atomic rotation were uncommitted in the source working tree. I'd not call them shipped.",
          keyPoints: [
            'Contract test with the port, not after',
            'Authorisation matrix and 429 tests earlier',
            'Split into reviewable PRs; tasks/todo.md only tracked the interview-guide task',
            '[confirm: current merge status of items 9 and 11]',
          ],
        },
      ],
      takeaway:
        'Rank fixes by silent damage, not by drama. Explain the migration ordering, not just the constraint.',
    },
    {
      id: 'ax-star-stories',
      title: 'Behavioural stories from real commits',
      level: 'core',
      setup:
        'The behavioural round. The repo is a solo-owner project, so the stories are about decisions and trade-offs, not coworker conflict. Keep each under two minutes.',
      steps: [
        {
          id: 'ax-star-stories-1',
          kind: 'open',
          interviewer: 'Tell me about a bug your tests did not catch.',
          modelAnswer:
            "Situation: I migrated the backend from Mongoose to Drizzle on Postgres. The API started returning id and currentWorkspaceId, but the React client still read _id and currentWorkspace._id. Task: find out why nothing failed, restore the client, and stop it recurring quietly.\n\nAction: every client test mocked the old shapes, so they passed against a backend that no longer existed. In the real app login redirected to /workspace/undefined and member removal sent the wrong id. I rewrote the API types to the real responses, added typed fixture builders so type changes break the tests at compile time, and added six backend contract tests with zod schemas that fail on a missing or renamed field. I also found the members endpoint no longer returned the assignable roles and fixed that.\n\nResult: drift now fails in two places. The lesson I repeat: a mock is a claim about another system, so something has to check the claim.",
          keyPoints: [
            'STAR order kept; under two minutes',
            'Commits 6c162d2, a324fe3, 80a5545',
            'Honest cost: it ran for weeks and was found by manual use, not monitoring',
            'Schemas are still copies: say the next step',
          ],
        },
        {
          id: 'ax-star-stories-2',
          kind: 'open',
          bridge: 'Now one about delivery.',
          interviewer: 'Tell me about a time you improved a delivery pipeline.',
          modelAnswer:
            "Situation: the deploy workflow ran on every push to main, relied on branch protection to have run tests, pushed latest immediately, only warned if the image scan timed out, and never ran migrations, so a schema change would deploy code expecting columns that didn't exist.\n\nTask: make it safe to trust without adding ceremony. Action: a verify job that deploy needs; push only the SHA tag, wait for the scan, fail on timeout or any critical finding, and only then move latest; run migrations and the role seed as a one-off ECS task with the service's own task definition, failing before the service update on a non-zero exit; add a programmatic migrator because the Drizzle CLI is a dev dependency and isn't in the image; and upload hashed frontend assets first, index.html last.\n\nResult: an untested or unscanned image can't reach latest, and migrations are part of the release. Open items: critical-only gate, no smoke test, mutable latest.",
          keyPoints: [
            'Commit d07170d',
            'Problem stated in terms of what could reach production',
            'Ends with open items, not a victory lap',
          ],
        },
        {
          id: 'ax-star-stories-3',
          kind: 'open',
          bridge: 'One about a result you could not trust.',
          interviewer: 'Tell me about something you learned from load testing.',
          modelAnswer:
            "Situation: I built a k6 suite for correctness and latency under concurrency. The first design had a few accounts making many calls, which tested one user's hot path, not a population. Action: I switched to shared-iterations with the user chosen from the iteration number, made fixtures persistent find-or-create because k6 skips teardown when setup throws, and documented that both rate limiters must be raised for one machine.\n\nThe important discovery: two runs had zero failed requests and every check passing while all latency thresholds failed, and my run script said zero errors. I changed it to read the threshold results and fail.\n\nResult: a trustworthy regression test and a clear statement of what it doesn't prove. Capacity: results varied about 2x on one machine.",
          keyPoints: [
            'k6 docs: teardown is skipped if setup fails; iterations are not evenly distributed over VUs',
            'Lesson: zero errors is not fast enough',
            'Thresholds are round numbers, not from an SLO',
          ],
        },
        {
          id: 'ax-star-stories-4',
          kind: 'mcq',
          bridge: 'Last: how do you phrase the Result when the work is not finished?',
          interviewer: 'Your atomic refresh rotation and its tests were uncommitted when you wrote the story. Which Result line is the honest one?',
          options: [
            {
              text: 'Single-use refresh tokens are now enforced in production',
              why: 'Not true if it is uncommitted and undeployed.',
            },
            {
              text: 'The tests all passed',
              why: 'You read them but did not run them. Do not claim a pass.',
            },
            {
              text: 'It is shipped but I will not discuss it',
              why: 'Evasive and untrue; the status should be stated plainly.',
            },
            {
              text: 'Single-use is enforceable under concurrency in the implementation and covered by integration tests against real Redis; the change is not yet merged and I have not run the suite myself, so the owner confirms it before release',
              why: 'Correct. It separates built, tested and shipped, which is what interviewers trust.',
            },
          ],
          answerIndex: 3,
        },
      ],
      takeaway:
        'Use the repo as your evidence, keep STAR short, and end every story with what is still open.',
    },
    {
      id: 'ax-rapid-fire',
      title: 'Rapid fire across the stack',
      level: 'warmup',
      setup: 'The interviewer switches to short questions. One or two sentences each; they will pick one and dig.',
      steps: [
        {
          id: 'ax-rapid-fire-1',
          kind: 'oneword',
          interviewer: 'Which SameSite value sends the cookie on top-level GET navigations but withholds it on cross-site POST requests?',
          accepted: ['Lax', 'SameSite=Lax', 'samesite lax'],
          explanation:
            'Lax is what the refresh cookie uses here. Strict never sends cross-site; None needs Secure and weakens CSRF defence. Lax blocks the cookie on a cross-site POST to /auth/refresh.',
        },
        {
          id: 'ax-rapid-fire-2',
          kind: 'mcq',
          bridge: 'Redis, then.',
          interviewer: 'What is the difference between MULTI/EXEC and a pipeline?',
          options: [
            {
              text: 'Pipelines are atomic; MULTI only batches round trips',
              why: 'Reversed: MULTI/EXEC is the atomic one and a pipeline only saves round trips.',
            },
            {
              text: 'MULTI/EXEC runs queued commands atomically with no other client interleaving; a pipeline only batches round trips, so other clients’ commands can interleave',
              why: 'Correct. The Redis scripting docs make the same point about pipelined requests. A Lua script gives the same atomicity for a conditional check-then-write.',
            },
            {
              text: 'They are the same',
              why: 'They are not: one is a transaction, the other a latency optimisation.',
            },
            {
              text: 'Neither is used here',
              why: 'createSession uses multi and listSessionsForUser uses pipeline.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ax-rapid-fire-3',
          kind: 'code-fill',
          bridge: 'Express.',
          interviewer: 'The API sits behind exactly one proxy, the ALB. Fill in the setting so req.ip is the real client address.',
          lang: 'typescript',
          template: `app.set("trust ___", ___);`,
          blanks: [['proxy'], ['1']],
          explanation:
            'trust proxy set to 1 trusts one hop, the ALB, so Express takes the client address from X-Forwarded-For as added by that proxy instead of using the ALB address. A wrong count is a classic rate-limit bypass, which is worth a test with a spoofed header.',
        },
        {
          id: 'ax-rapid-fire-4',
          kind: 'open',
          bridge: 'Give me a burst.',
          interviewer: 'Rapid fire, thirty seconds: bcrypt for passwords but SHA-256 for tokens, HS256 versus RS256, and why pin the JWT algorithms.',
          modelAnswer:
            "Passwords are low entropy and need a slow, salted hash, so bcrypt, cost 10 here. Reset and refresh tokens are 32 random bytes or a signed JWT, high entropy, so a fast one-way hash like SHA-256 is enough to stop a Redis read from yielding a usable credential.\n\nHS256 uses one shared secret to sign and verify. RS256 signs with a private key and verifies with a public one, so verifiers can't mint tokens. HS256 is fine when the issuer and verifier are the same API, as here, but rotating the secret logs everyone out.\n\nI pin algorithms on verify so a token claiming another algorithm, including none, fails.",
          keyPoints: [
            'Entropy explains the hash choice',
            'HS256 vs RS256: who can mint tokens',
            'Pinning algorithms is the allow-list (jsonwebtoken docs)',
            'bcryptjs is pure JavaScript and runs on the main thread: mention if asked about CPU',
          ],
        },
        {
          id: 'ax-rapid-fire-5',
          kind: 'oneword',
          bridge: 'A couple more on the infra side.',
          interviewer: 'What is the default time ECS waits between SIGTERM and SIGKILL for a Fargate container if you set no stopTimeout (in seconds)?',
          accepted: ['30', '30 seconds', 'thirty'],
          explanation:
            'The ECS task definition docs say the default stopTimeout is 30 seconds (maximum 120 on Fargate with the required platform version). The app force-exits after 10 seconds, so it always leaves first. Also note the ALB deregistration delay is set to 30 s in this repo.',
        },
      ],
      takeaway:
        'Short answers should still be precise, and each should connect to a place in your own code.',
    },
    {
      id: 'ax-weakest-traps',
      title: 'Weakest points and the claims you must not make',
      level: 'deep',
      setup: 'The closing questions: be honest about the weakest points, and do not say anything the repo cannot back up.',
      steps: [
        {
          id: 'ax-weakest-traps-1',
          kind: 'open',
          interviewer: 'Be honest: what is the single weakest point of this system?',
          modelAnswer:
            "Transport and environment, not application code. The application layer has had a systematic pass: logging, takeover, rotation, constraints, dependencies. But the API is reached over an ALB whose HTTPS story depends on a certificate that has been self-signed in the past, there is exactly one environment and it is production, so I can't test changes anywhere safe, and there's no WAF.\n\nAfter that, authorisation by convention in controllers, which works and has spot checks but nothing stops the next route forgetting the guard. Third, no MFA and no audit log, which matter the moment it's sold to a customer.\n\nIf I had a week: a real domain and certificate with HTTP redirected to HTTPS, API and SPA under one site so the cookie works by design, a post-deploy smoke test, then a second environment from the same Terraform modules.",
          keyPoints: [
            'Names transport/environment, then authorisation structure, then audit and MFA',
            'Week plan is ordered by dependency, not by effort',
            'WAF in front of an unfinished TLS story is polishing the wrong layer',
            '[confirm: the current ALB certificate and domain status before you say this out loud]',
          ],
        },
        {
          id: 'ax-weakest-traps-2',
          kind: 'mcq',
          bridge: 'Which of these would you say in the room?',
          interviewer: 'Which statement can you safely make about this repo?',
          options: [
            {
              text: 'The SPA is served by CloudFront and the API sits directly behind the ALB; a cacheAside helper exists and is tested but nothing calls it; non-members get 401 today, which should be 403 or 404',
              why: 'Correct. Each of these is verified against the code in the source guide.',
            },
            {
              text: 'CloudFront fronts the API and the health checks are split into liveness and readiness',
              why: 'Both are wrong: the CloudFront module is frontend-only and there is one /health endpoint.',
            },
            {
              text: 'There is a staging environment and the frontend has an E2E and coverage gate',
              why: 'Only dev exists and it is the live one; the client has component tests only.',
            },
            {
              text: 'The tests passed and coverage is 90 percent',
              why: 'You read the tests but did not run them, and the gate is configured, not measured.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ax-weakest-traps-3',
          kind: 'open',
          bridge: 'Okay. Two weeks. What do you do first?',
          interviewer: 'You have the first two weeks. What do you do, in what order, and why?',
          modelAnswer:
            "First the half-day items that remove real failure modes: the pool error listener and timeouts, the liveness and readiness split, wrapping the multi-write service in a transaction, mapping unique violations correctly, escaping wildcard characters in search, a constant-time compare for the metrics token, and labelling unmatched routes. Then, with the owner, the items that need decisions and money: the domain and certificate, and the deploy path with a task definition revision per release, a smoke test and SHA-pinned actions. Then the structural work: the route-level authorisation middleware and parallel lookups, protected by the tests I add first: the role by route matrix, the 429 test and the degraded-dependency tests.\n\nThe ordering principle is ranked by impact times likelihood over effort, and I'd show the table rather than defend each item from memory.",
          keyPoints: [
            'Quick wins first, then decisions and money, then structure',
            'Tests added before the structural change',
            'Ranking rule stated: impact times likelihood over effort',
            'Cites the repo table (15 weak points) rather than reciting from memory',
          ],
        },
        {
          id: 'ax-weakest-traps-4',
          kind: 'open',
          bridge: 'Last question: what do you ask us?',
          interviewer: 'Do you have any questions for us?',
          modelAnswer:
            "A few, aimed at what this project taught me. What's your stance on tests against real dependencies versus mocks, and how long can a pull request suite run before people route around it? How do you handle session revocation: server-bound sessions or short-lived stateless tokens? Do you have a staging environment with production-shaped data, and what gates promotion? How is migration safety enforced during rolling deploys? What are your SLOs and which alerts page a human? And the one I care most about: what was your last incident, and what did you change in the system, not just the code, afterwards?",
          keyPoints: [
            'Questions mirror the project: tests, sessions, staging, migrations, SLOs, incidents',
            'Last one tests whether the team learns systemically',
          ],
        },
      ],
      takeaway:
        'Lead with the weakest point, keep an accuracy list of claims you must not make, and ask questions that come from your own lessons.',
    },
  ],
}
