import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: 'astrix-testing-cross',
  readingMinutes: 45,
  intro:
    "AstriX is a Jira-style project manager: an Express and TypeScript API on Postgres and Redis, a React single-page app, Terraform on AWS and GitHub Actions. This chapter covers the two things that tie all of those layers together. Part A is the real test suite: how it starts throwaway databases, why it avoids mocks for anything stateful, how it proves that a Redis script is atomic, and where it is weak. Part B is the cross-layer material you need when an interviewer stops asking about one file and starts asking about the whole system: how you would design it, what breaks at 100 times the load, how a request is secured from browser to database, what happens when Redis or Postgres fails, and how you talk honestly about a project whose best fixes are still in a working tree. Everything here comes from the author's own repo and a code-grounded review of it, with the framework behaviour checked against official documentation. Two rules run through it: say what you ran and what you only read, and name the weak spot before the interviewer does.",
  sections: [
    {
      id: 'what-and-why',
      title: 'What is being tested, and why real databases',
      blocks: [
        {
          type: 'p',
          text: "Start with the problem a test suite has to solve. A backend is mostly a thin layer of logic sitting on top of stateful systems. In AstriX the interesting behaviour is not in the arithmetic of a function but in what Postgres refuses to store (a duplicate invite code), what Redis does atomically (rotating a refresh token exactly once) and what happens when two requests arrive together. If your tests replace those systems with fakes, you are testing your assumptions about them, not the systems. That is the central design choice of this suite, and almost every other decision follows from it.",
        },
        {
          type: 'p',
          text: "The history matters because it explains the shape. AstriX began on MongoDB with Mongoose, and its original suite mocked every model. When the project moved to Postgres with Drizzle, three UNIQUE guarantees were silently lost in the port, and the API response shapes changed from `_id` to `id`. The mocked tests could not notice either problem. The suite was then rebuilt around real containers and later got contract tests. Reading the suite as a response to those failures is the easiest way to remember it and the most convincing way to explain it.",
        },
        {
          type: 'terms',
          items: [
            { term: 'Unit test', meaning: 'Exercises one function or module with nothing external. Fast and exhaustive. In AstriX: zod schemas, small utilities, config loading, error-handler branches, logger redaction.' },
            { term: 'Integration test', meaning: 'Runs real code against real dependencies. In AstriX the services run against a real Postgres 16 and Redis 7 container.' },
            { term: 'End-to-end (e2e) test', meaning: 'Drives the whole app through its public interface. Here that means the real Express app, mounted by supertest, with no port and no browser.' },
            { term: 'Contract test', meaning: 'Pins the data shape that two components agree on. Here: zod schemas that mirror the client types and fail on a missing or renamed field.' },
            { term: 'Testcontainers', meaning: 'A library that starts disposable Docker containers from test code, so a test run can bring its own Postgres and Redis.' },
            { term: 'Test double', meaning: 'Any stand-in used in a test: a dummy, stub (canned answers), spy (records calls), mock (verifies expectations) or fake (a small working implementation).' },
            { term: 'Flaky test', meaning: 'A test whose result changes without a code change. Common causes are shared state, real time, randomness, concurrency and network.' },
            { term: 'Atomic', meaning: 'All of an operation happens or none of it does, with nothing able to interleave. Redis runs a Lua script as one such step.' },
          ],
        },
        {
          type: 'table',
          caption: 'The inventory, as counted from the repo. Case counts are a grep of it( and test( calls, which I re-ran and matched. They are not a coverage report.',
          head: ['Layer', 'Files', 'Cases', 'Talks to', 'Where'],
          rows: [
            ['Unit', '20', '~201', 'Nothing external (mocked email SDK, fake req/res)', 'backend/tests/unit'],
            ['Integration', '10', '~102', 'Real Postgres 16 and Redis 7', 'backend/tests/integration (+ /redis)'],
            ['E2E', '7', '~51', 'buildApp() over supertest, real Postgres and Redis', 'backend/tests/e2e'],
            ['Contract', 'inside e2e', '6', 'Same as e2e', 'backend/tests/e2e/contract.e2e.test.ts'],
            ['Frontend', '22', '~70', 'jsdom with mocked API modules', 'client/src/**/__tests__'],
            ['Load', 'k6 scripts', 'n/a', 'A running backend', 'backend/loadtest'],
          ],
        },
        {
          type: 'p',
          text: "Is it a pyramid? Partly. By case count the unit layer is widest (about 201 against 102 against 51), but those units are mostly validation schemas and utilities, cheap cases with many boundaries. Everything with behaviour that touches state is tested one level up, with real dependencies. That is closer to the testing trophy (static analysis at the base, few units, most weight on integration, few e2e) for the stateful parts and a pyramid for the pure parts. There is no browser e2e (no Playwright or Cypress) and no Pact. Say that last sentence yourself; it is the biggest hole.",
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Numbers you can and cannot say',
          text: "You can say 37 backend test files and roughly 350 cases, because that is a count of the source. You cannot say a coverage percentage or a run time: the coverage gate is configured at 90/85/90/90, but the achieved figure was not measured, and a stale coverage folder from the MongoDB era sits on disk. If you have since run it, quote the number with the date.",
        },
      ],
    },
    {
      id: 'harness',
      title: 'The harness: Vitest, globalSetup and testcontainers',
      blocks: [
        {
          type: 'p',
          text: "Vitest is the test runner. Three of its options define the whole harness, so learn them precisely. `globalSetup` is a module that runs once before any test worker starts, and only if at least one test is queued. It can return a function that Vitest calls at the end as teardown. `setupFiles` runs once per test file, inside the worker. `fileParallelism: false` makes files run one at a time; the Vitest documentation says it forces the worker count to one.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `    // Boots real Postgres 16 + Redis 7 containers once for the whole run
    // and publishes DATABASE_URL/REDIS_URL into process.env for every test file.
    globalSetup: ["./tests/setup/global-setup.ts"],

    // ORDER MATTERS: test-env.setup.ts sets the env vars src/config/app.config.ts
    // needs at import time; reset-between-tests.ts truncates Postgres and flushes
    // Redis before every single test.
    setupFiles: [
      "./tests/setup/test-env.setup.ts",
      "./tests/setup/reset-between-tests.ts",
    ],

    testTimeout: 30000,
    hookTimeout: 60000,
    teardownTimeout: 60000,

    // All files share the SAME containers, so a TRUNCATE in one file would race
    // another file's assertions. Run files one at a time.
    fileParallelism: false,`,
          caption: 'backend/vitest.config.ts, abridged and verified against the repo. Notice that the comments explain why, which is the part you want to be able to say aloud.',
        },
        {
          type: 'p',
          text: "Why globalSetup and not setupFiles for the containers. Starting a Postgres container takes seconds. If every one of 37 files started its own, container start-up would dominate the run. There is a second, subtler reason: `src/db/client.ts` and `src/redis/client.ts` open their connections when they are imported, so `DATABASE_URL` and `REDIS_URL` must already be in the environment before any test file imports them. A globalSetup that sets `process.env` before workers are created guarantees that ordering.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `export default async function setup(): Promise<() => Promise<void>> {
  [postgresContainer, redisContainer] = await Promise.all([
    new PostgreSqlContainer("postgres:16").start(),
    new GenericContainer("redis:7").withExposedPorts(6379).start(),
  ]);

  const databaseUrl = postgresContainer.getConnectionUri();
  const redisUrl = \`redis://\${redisContainer.getHost()}:\${redisContainer.getMappedPort(6379)}\`;

  const migrationPool = new Pool({ connectionString: databaseUrl });
  const migrationDb = drizzle(migrationPool);
  await migrate(migrationDb, {
    migrationsFolder: path.resolve(__dirname, "../../src/db/migrations"),
  });
  await migrationPool.end();

  await seedRoles(databaseUrl);

  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;

  return async () => {
    await Promise.all([postgresContainer.stop(), redisContainer.stop()]);
  };
}`,
          caption: 'backend/tests/setup/global-setup.ts:43-67 (verified). Both containers start in parallel, the real Drizzle migrations run, the three roles are seeded, and the returned function is the teardown.',
        },
        {
          type: 'p',
          text: "Five things to notice. First, `Promise.all` makes the cold start the slower of the two containers rather than their sum. Second, the images are pinned to a major version to match `docker-compose.yml` and the shape of production; that gives parity by major version only. Third, the real migrations run, the same SQL files the deploy runs, which is what catches a `schema.ts` change with no matching migration and constraint regressions. A hand-written `CREATE TABLE` in a fixture would catch neither. Fourth, `seedRoles` inserts OWNER, ADMIN and MEMBER with `onConflictDoNothing`, because every service assumes those rows exist. Fifth, the container host port is random, so there is no port clash with a local database. The `getConnectionUri()` method is the documented way to get a connection string from the testcontainers Postgres module.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why parallel start-up matters, with illustrative numbers',
          text: "Suppose, purely for illustration, that pulling and starting Postgres takes 6 s and Redis takes 2 s. Started one after the other, set-up costs 6 + 2 = 8 s. Started with Promise.all it costs max(6, 2) = 6 s. The saving is the smaller of the two, so it grows when the containers are similar in weight. Now compare with a container per file: 37 files at 8 s each would be 296 s of set-up alone, against 6 s once. That ratio, not the exact seconds, is the reason for globalSetup. These seconds are invented to show the arithmetic; the project has not recorded a real cold-start time.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the documentation says',
          text: "The Vitest globalSetup page describes the contract used here: setup runs before test workers are created, only when at least one test is queued, and a default export can return a teardown function; multiple setups run in order and teardowns in reverse. It also describes a different scope, so tests cannot read globals defined there, which is why this repo passes connection strings through process.env. The Vitest projects guide adds one gotcha for the improvement discussed later: inline projects do not inherit the root globalSetup.",
        },
        {
          type: 'p',
          text: "What the containers do not reproduce. Production Postgres is Neon and Redis is an external managed instance. The containers match the engine major versions but not hosted behaviour: pooled endpoints, scale-to-zero wake-up, idle-connection resets and TLS. That matters because the pool has no error handler (see the reliability section). Be explicit about it; an interviewer who hears 'we test against real Postgres' will probe for what 'real' leaves out.",
        },
      ],
    },
    {
      id: 'isolation',
      title: 'Isolation and determinism with shared containers',
      blocks: [
        {
          type: 'p',
          text: "Sharing two containers across 37 files is fast and creates the central risk of the suite: one test can leave state behind that changes another test's result. The suite answers with four mechanisms, and you should be able to name them in order. A global reset before every test, serial file execution, unique generated data, and neutralised side effects.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `export const resetDatabase = async (): Promise<void> => {
  await db.execute(
    \`TRUNCATE TABLE tasks, accounts, workspace_members, projects, workspaces, users RESTART IDENTITY CASCADE\`
  );
};

export const resetRedis = async (): Promise<void> => {
  await redis.flushall();
};

beforeEach(async () => {
  await resetDatabase();
  await resetRedis();
});`,
          caption: 'backend/tests/setup/reset-between-tests.ts:17-30 (verified). roles is deliberately absent: it is reference data seeded once.',
        },
        {
          type: 'p',
          text: "Read the TRUNCATE closely. `TRUNCATE` is cheaper than `DELETE` because it does not scan rows. `RESTART IDENTITY` resets sequences. `CASCADE` also empties tables that have foreign keys pointing at the listed ones, which matters because `users.current_workspace_id` and `workspaces.owner_id` reference each other, so a delete order that satisfies both is awkward. The `roles` table is left out on purpose: truncating it would remove OWNER, ADMIN and MEMBER, and the first registration would then fail with 'Owner role not found' far from the real cause.",
        },
        {
          type: 'p',
          text: "`FLUSHALL` has a second job beyond clearing sessions. It resets the rate-limit counters. The auth limiter allows five failed attempts per fifteen minutes per IP, and every supertest request comes from the same address. Without the flush, a counter from an earlier test would start returning 429 in a later one.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: a counter that leaks between tests',
          text: "The auth limiter key is the client IP, here always the loopback address. Test A logs in with a wrong password four times (counter 4 of 5). Test B, which ran next without a flush, logs in with a wrong password twice. Attempts 5 and 6 total: the fifth fails with 401 and the sixth returns 429, even though test B only made two attempts. With FLUSHALL in beforeEach, test B starts at counter 0 and ends at 2. Note the detail that skipSuccessfulRequests is on: only failed logins count, so successful logins in between would not have moved the counter.",
        },
        {
          type: 'table',
          caption: 'Where flakiness could come from and what the suite does about each source.',
          head: ['Source', 'What the suite does'],
          rows: [
            ['Shared state between tests', 'TRUNCATE CASCADE plus FLUSHALL in a global beforeEach'],
            ['Files clobbering each other', 'fileParallelism: false'],
            ['Unique-constraint collisions', 'Emails built from Date.now() plus a counter or random suffix'],
            ['Real clock and TTLs', 'Real 1100 ms sleeps against 1 s TTLs (fake timers cannot advance a Redis server clock)'],
            ['JWT iat resolution', 'A 1100 ms sleep so a rotated token is not byte-identical'],
            ['Network egress', 'RESEND_API_KEY unset, so the email provider only logs; Google token exchange excluded'],
            ['Log noise', 'Logger level silent when NODE_ENV is test'],
          ],
        },
        {
          type: 'p',
          text: "The honest cost of this design: setupFiles and globalSetup are global, so about 200 pure unit tests each pay a TRUNCATE and a FLUSHALL they do not need, and a unit-only run still boots both containers, so a laptop without Docker cannot run any test. The fix is Vitest projects: a unit project with no containers and no reset hook, and an integration project that carries the container set-up. Declare the globalSetup on the integration project explicitly, since inline projects do not inherit the root one.",
        },
        {
          type: 'code',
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
          caption: 'Proposed, not in the repo. Shape follows the Vitest projects guide; check which options (such as fileParallelism) are allowed per project in the version you run.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A reset hook is a promise you can break with one word',
          text: "Adding roles to the TRUNCATE list looks like thoroughness and breaks nearly every integration and e2e test. Likewise, a spy created with vi.spyOn in one test leaks into the next unless restoreAllMocks runs in afterEach; the Vitest docs say restoreAllMocks restores spies made with vi.spyOn but does not clear mock history or reset implementations of other mocks. Treat the reset layer as shared infrastructure and change it deliberately.",
        },
      ],
    },
    {
      id: 'doubles',
      title: 'Mocks, fakes, spies and config read at import time',
      blocks: [
        {
          type: 'p',
          text: "After the migration, the unit layer shrank to code that is pure or whose behaviour depends on module-load configuration. The rule the author follows: mock at process boundaries you do not own, and use the real thing for anything whose semantics you rely on. The email vendor and Google are boundaries you do not own. Postgres uniqueness, `ILIKE`, Lua atomicity and `GETDEL` are semantics you rely on. Mocking an ORM mostly tests the mock; the Mongo-era suite mocked every model and a missing unique index was invisible.",
        },
        {
          type: 'table',
          caption: 'The test-double taxonomy (Meszaros and Fowler) applied to this repo.',
          head: ['Double', 'Example in the repo', 'Why that one'],
          rows: [
            ['Fake', 'A pino Writable sink that captures real log lines; createMockReqRes()', 'Real behaviour, asserts on observable output, survives refactors'],
            ['Spy with stub', 'vi.spyOn(emailProvider, "sendPasswordResetEmail").mockResolvedValue(undefined)', 'Capture an outgoing secret at a boundary we own'],
            ['Module mock', 'vi.doMock("resend", ...)', 'A third party we cannot call; needs per-test variation'],
            ['Real', 'Postgres 16 and Redis 7 containers', 'The behaviour is the database'],
            ['Deliberately absent', 'ioredis-mock, SQLite instead of Postgres', 'They do not implement Lua or Postgres constraints identically, so they give false confidence'],
          ],
        },
        {
          type: 'p',
          text: "Here is the logger test, which is the clearest example of a fake. It captures real pino output into an in-memory sink and asserts that a secret string never appears. Because it checks what would reach CloudWatch rather than how redaction is configured, it keeps working if the redaction mechanism changes.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `const captureLine = async (payload: Record<string, unknown>): Promise<string> => {
  const { createLogger } = await import("../../../src/utils/logger");
  let output = "";
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      output += chunk.toString();
      callback();
    },
  });
  createLogger(sink, "info").info(payload, "request completed");
  return output;
};

it("never writes the Authorization header", async () => {
  const payload = { req: { headers: { authorization: "Bearer secret-access" } } };
  const line = await captureLine(payload);
  expect(line).not.toContain("secret-access");
});`,
          caption: 'backend/tests/unit/utils/logger.test.ts:36-64 (verified shape). Compare it with a mock of pino, which would assert that a method was called.',
        },
        {
          type: 'p',
          text: "Now the awkward case: configuration computed when the module is first imported. `app.config.ts` computes the refresh-cookie `SECURE` flag once, as `NODE_ENV` not equal to `development`. A static `import` at the top of a test file runs before the test body sets the environment variable, and the module system caches the result, so every assertion sees the first value. The fix is to set the environment, call `vi.resetModules()` to clear the registry, then load the module with a dynamic `import()`. The Vitest documentation is explicit that top-level imports cannot be re-evaluated, which is why a dynamic import is required.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `describe("cookie flags", () => {
  beforeEach(() => vi.resetModules());

  it("is false in development, so local HTTP dev can set and read the cookie", async () => {
    process.env.NODE_ENV = "development";
    const { config } = await import("../../../src/config/app.config");
    expect(config.COOKIE.SECURE).toBe(false);
  });

  it("is true in production, so the refresh token is never sent over plain HTTP", async () => {
    process.env.NODE_ENV = "production";
    const { config } = await import("../../../src/config/app.config");
    expect(config.COOKIE.SECURE).toBe(true);
  });
});`,
          caption: 'Pattern from tests/unit/config/app.config.test.ts. The wrong version imports config at the top of the file and passes for the wrong reason.',
        },
        {
          type: 'p',
          text: "It works, but treat it as a design smell. A function of its inputs is testable with plain arguments: `findProductionConfigProblems(env)` takes the environment as a parameter, so its tests build an object and assert. That function is the fail-fast gate for production boot. It refuses to start when required settings are missing, point at localhost, or still hold `CHANGE_ME`, the placeholder Terraform writes into SSM for the two secrets that are set out of band so real values never land in the Terraform state.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Doubles and Vitest, from the docs',
          text: "Vitest documents that vi.mock is hoisted to the top of the file while vi.doMock is not, and that vi.doMock only affects later dynamic imports. vi.hoisted exists because hoisted mock factories cannot reference ordinary variables declared further down: they would be in the temporal dead zone. The client axios test uses it to capture the interceptor callbacks from a mocked axios.create and call them directly. The trade-off is that this is a white-box test of closure state, and it cannot catch cookie or CORS problems.",
        },
      ],
    },
    {
      id: 'atomicity',
      title: 'Proving atomicity: Lua, GETDEL and concurrent tests',
      blocks: [
        {
          type: 'p',
          text: "Some correctness properties only exist under concurrency, and only a real server can show them. AstriX has two of them in Redis. Refresh tokens are single use: once rotated, the old one must stop working, and if an old one is presented again the whole session is treated as stolen. Password-reset tokens are single use: consuming one deletes it.",
        },
        {
          type: 'p',
          text: "Define the failure first. A naive rotation reads the session, compares the stored hash with the presented one, then writes the new hash. That is three steps across two round trips, and JavaScript awaits in between. Two requests carrying the same cookie can both read the old hash, both pass the comparison, and both write a new hash, so both receive a valid rotated token and single-use is broken.",
        },
        {
          type: 'code',
          lang: 'text',
          source: `Non-atomic (read, compare, write as separate Redis calls)

  time  request A                       request B                       stored hash
  t1    HGET hash -> "current"                                          current
  t2                                    HGET hash -> "current"          current
  t3    compare ok, HSET "next-a"                                       next-a
  t4                                    compare ok (already read),      next-b
                                        HSET "next-b"
  result: both got "rotated"; two valid refresh tokens exist

Atomic (one EVAL script)

  t1    EVAL ... presented "current"   -> rotated, hash = next-a        next-a
  t2                                   EVAL ... presented "current"     next-a
                                       -> stored != presented -> reused
  result: exactly one "rotated", one "reused"`,
          caption: 'The interleaving that the Lua script removes. A script runs as a single step on the server, so request B cannot read between A reading and A writing.',
        },
        {
          type: 'code',
          lang: 'text',
          source: `if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'rotated'`,
          caption: 'The COMPARE_AND_ROTATE script in backend/src/services/redis/session.service.ts:66-72 (verified). It touches only KEYS[1], which is also what Redis Cluster requires. In the source review this change and its tests were uncommitted; say its merge status truthfully.',
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `it("lets exactly one of two concurrent refreshes with the same token win", async () => {
  const sessionId = await createSession({ userId: "user-cas-3", refreshTokenHash: "current" });

  const outcomes = await Promise.all([
    compareAndRotateSessionToken(sessionId, "current", "next-a"),
    compareAndRotateSessionToken(sessionId, "current", "next-b"),
  ]);

  expect(outcomes.sort()).toEqual(["reused", "rotated"]);
});`,
          caption: 'tests/integration/redis/session.service.integration.test.ts:156-168 (verified). The sorted outcomes remove any dependence on which call lands first.',
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What Redis guarantees and what it does not',
          text: "The Redis scripting documentation states that Redis guarantees a script's atomic execution and that all server activity is blocked for the script's entire runtime, so a script's effects have either not happened yet or have already happened. The same page notes that in a pipelined request commands run in order but other clients' commands may be interleaved between them. That is the honest answer to a sharp question: Promise.all on one ioredis connection sends the commands down one socket in order, so the test mainly proves the check and the write are one unit and guards against someone replacing the script with separate commands. A stronger race test uses separate connections, many repetitions, or concurrent HTTP requests.",
        },
        {
          type: 'p',
          text: "For reset tokens the primitive is `GETDEL`, available from Redis 6.2: it returns the value and deletes the key in one step, so two concurrent consumers cannot both receive the user id. The test starts two `consumeToken` calls and asserts that exactly one resolves and the other gets null. Where atomicity is not tested: Postgres rollback. `registerUserService` is a transaction and its test covers only the happy path. A forced failure (delete the OWNER role first so the third insert throws, then assert no users row remains) would prove the rollback. `removeMemberFromWorkspaceService` is multi-statement and not transactional at all, which is a code gap, not just a test gap.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The product consequence of strict single-use',
          text: "When the loser of the race gets reused, the service deletes the session. Inside one tab the axios interceptor serialises refreshes with an isRefreshing flag and a queue. Two tabs share one cookie and are separate JavaScript contexts, so two tabs refreshing at the same moment can present the same cookie and the loser is logged out. A network error after the server rotated but before the client stored the new cookie looks like reuse as well. The usual mitigation is a short grace window that also accepts the previous hash once, at the cost of a slightly longer window in which a stolen previous token works. Add a metric for reuse outcomes first so you can tell tab races from theft.",
        },
      ],
    },
    {
      id: 'contract-frontend',
      title: 'Contract tests, frontend tests and the _id bug',
      blocks: [
        {
          type: 'p',
          text: "This is the best story in the project and worth telling in full. After the Postgres port the API returned `id` and `currentWorkspaceId`. The React client still read `_id` and `currentWorkspace._id`. In the real app, login redirected to `/workspace/undefined`; removing a member sent a membership id where the route wanted a user id; permissions were read from an array the backend never sent. Every client test passed, because every client test mocked the old shapes. A mock is a claim about another system, and nothing checked the claim.",
        },
        {
          type: 'p',
          text: "The fix has three layers, on purpose. Rewrite the client API types to match the real responses. Add typed fixture builders on the client, so a change to a type fails `tsc` in the tests. Add contract tests on the server that call the real endpoints and validate the response bodies with zod schemas copied from the client types.",
        },
        {
          type: 'code',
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
          caption: 'backend/tests/e2e/contract.e2e.test.ts:1-35, 70-73 (verified). z.object ignores extra fields by default, so additive backend changes pass while a rename or removal fails. expectShape makes Vitest print the zod issue list as the failure diff.',
        },
        {
          type: 'p',
          text: "Four design points. Non-strict objects are the right strictness for a consumer contract: it should fail on a missing or renamed field and tolerate new ones. Nullability is part of the contract (`assignee` and `dueDate` are nullable because the service uses left joins). There are six cases: login, current user, workspace list, members (which also pins the `roles` list the picker needs), projects and tasks. And the schemas are hand-copied, so they must change in the same pull request as the client type file.",
        },
        {
          type: 'table',
          caption: 'Options for removing the duplication between client types and contract schemas.',
          head: ['Option', 'Gain', 'Cost'],
          rows: [
            ['Shared workspace package of zod schemas, with z.infer on the client', 'One definition is both the compile-time type and the test oracle', 'Build tooling change on both sides'],
            ['OpenAPI first, generate client types', 'Documented API, can feed fuzzing tools', 'The repo has Swagger schemas but no documented paths; needs real work first'],
            ['Pact', 'Consumer-driven, provider verifies in CI', 'Broker and publishing pipeline, heavy for one consumer in one repo'],
            ['Today: copy the shape into a test', 'Cheap, works now', 'Copies can drift if only one side is edited'],
          ],
        },
        {
          type: 'p',
          text: "What a shape test cannot catch: a field that keeps its name and type but changes meaning, status code changes, header and cookie changes, and every endpoint outside the six cases (create and update responses, the sessions list, analytics). Say that. A related limit is on the client: `renderWithProviders` wraps components in a fresh `QueryClient` with retries off, a `MemoryRouter`, the nuqs adapter and the toaster, and the API module is mocked, so the network is never exercised. MSW would run the real API module and interceptors by intercepting at the network layer, but its handlers are hand-written too, so it reduces drift only if they share the schemas.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: how the three layers would have caught it',
          text: "Imagine the backend renames currentWorkspaceId to activeWorkspaceId. Layer 1, server contract test: the login case validates the user with currentWorkspaceId required, so safeParse fails and the readable issue shows the path currentWorkspaceId and a message that it is required; the backend CI fails before merge. Layer 2, client typed builders: if someone updates the client UserType to the new name, buildUser(overrides) no longer type-checks anywhere a test still sets the old field, so tsc fails. Layer 3 is the process: both files change in one pull request. Before the fix none of the three existed, so the rename passed everything and was found by hand weeks later.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Supertest and the app/listen split',
          text: "The supertest README says you can pass it an http.Server or a function such as an Express app, and that if the server is not already listening it binds an ephemeral port for you. That is why AstriX separates app.ts, which assembles the app through buildApp without calling listen, from index.ts, which owns startup, the database ping and graceful shutdown. It is the single design decision that made end-to-end tests trivial. If an interviewer asks what you would keep, say this one.",
        },
      ],
    },
    {
      id: 'time-load-coverage',
      title: 'Time, load tests and what coverage really tells you',
      blocks: [
        {
          type: 'p',
          text: "Three tools measure the suite from outside: tests that wait for real time, a k6 load test, and a coverage gate. Each can lie if you read it naively, so learn what each claims.",
        },
        {
          type: 'p',
          text: "Time first. Redis expiry runs on the server's clock, and Node's fake timers cannot advance it, so the TTL tests set a one-second TTL, sleep 1100 ms and assert the key is gone. That is three tests (sessions, single-use tokens, the cache helper). A fourth sleep covers JWTs: the `iat` claim is a NumericDate in seconds, so two tokens signed in the same second can be byte-identical, which would defeat the rotation test. In total about 4.4 seconds of the run is waiting. A sleep that guesses when an async thing finishes is an anti-pattern; a sleep that waits for a real expiry is the test. Where you control the clock, inject it: jsonwebtoken accepts an explicit `iat` when signing and a `clockTimestamp` when verifying.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `// k6 options (schematic of backend/loadtest/scenarios.js). A threshold is the
// condition that must be TRUE for the run to pass.
export const options = {
  thresholds: {
    http_req_failed: ["rate<0.05"],
    "http_req_duration{scenario:task_crud}": ["p(95)<1000"],
  },
};`,
          caption: 'Writing rate>0.05 instead of rate<0.05 would make the run pass only when more than 5 percent of requests fail.',
        },
        {
          type: 'p',
          text: "The load suite has three scenarios (workspace, project and task create-then-delete) on the `shared-iterations` executor, which runs a fixed number of iterations shared between virtual users. The k6 documentation notes iterations are not guaranteed to be evenly distributed across VUs, which is fine here because the user is chosen from the global iteration number with a modulo, so every operation can hit a different account. Two operational facts from the k6 docs: data returned from `setup()` must be plain JSON-compatible data, and if `setup()` throws, `teardown()` is not called, so fixtures are persistent find-or-create rather than per-run. Because one machine is one IP, both the 300-per-15-minute API limiter and the 5-failed-per-15-minute auth limiter have to be raised for a run.",
        },
        {
          type: 'p',
          text: "What it proves: correctness under concurrency with a diverse population, with no failed requests in the clean runs. What it does not prove: capacity. The repo's own README says the same configuration failed the p95 threshold by roughly 2x on one run and passed on another with no code change, the backend was OOM-killed on a laptop, and there is no stress or soak run. The most useful lesson: two runs had zero failed requests and all checks passing while every latency threshold failed, and the run script said zero errors. It was changed to read the threshold results.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: 100 percent line coverage, weak test',
          text: "Take the e2e test titled as proving the password reset rotates the password and revokes sessions. Its body calls forgot-password and then asserts the old session list is non-empty. It executes the forgot-password handler, so those lines count as covered. Now imagine four mutations of the reset code: skip the token lookup, skip the password update, skip the session revocation, return 200 early. The test asserts only that a session still exists, so none of the four makes it fail. Mutants killed: 0 of 4, a mutation score of 0 percent, while line coverage for that code can read 100 percent. That gap is the argument for mutation testing on the security-critical files. These four mutants are illustrative; no mutation run exists for the repo.",
        },
        {
          type: 'p',
          text: "The gate itself is a v8 coverage provider with thresholds of 90 statements, 85 branches, 90 functions and 90 lines, enforced in two places: the pull request check and a `verify` job in the deploy workflow. The second place exists because deploys run on push to main and must not rely on branch protection having run the tests; a direct push or a merge with checks skipped would otherwise ship untested code. Coverage is a floor of code executed, not evidence of meaningful assertions. There are exclusions worth knowing: `google.provider.ts` is excluded with a comment saying there is no live Google double, although a unit test file for it exists, and `src/db/migrate.ts` is not excluded and has no test. Treat the thresholds as configured, not measured.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'How builders run mutation and load checks',
          text: "Mutation testing tools such as Stryker re-run the suite for every mutant, which is slow when each run starts Docker containers, so teams scope them to the highest-risk directories and run them on a schedule rather than on every pull request. For load tests, Grafana k6's guidance is that thresholds are the pass-fail criteria, so a pipeline must read them instead of counting errors. Both match what the AstriX source recommends: Stryker on auth.service and the Redis services nightly, and a run script that fails on a crossed threshold.",
        },
      ],
    },
    {
      id: 'cross-layer-map',
      title: 'The whole system: data ownership and the request path',
      blocks: [
        {
          type: 'p',
          text: "Part B starts from a map. Interviewers at the cross-layer stage ask questions that touch five systems at once, so you need one picture of who owns what. The rule that makes the design reasoned rather than accidental is that each datum has exactly one owner, and operations that touch two stores order their side effects.",
        },
        {
          type: 'table',
          caption: 'The consistency map from the source review: what lives where.',
          head: ['Data', 'Store', 'Key or table', 'Lifetime'],
          rows: [
            ['Users, accounts, workspaces, members, projects, tasks', 'Postgres (Neon)', 'Tables in backend/src/db/schema.ts', 'Durable, source of truth'],
            ['Role permissions', 'Code map and roles.permissions column', 'RolePermissions seeded by seed-roles.ts', 'Code decides authorisation; the column is not read for it'],
            ['Session', 'Redis hash', 'session:{id}', '7 days, re-armed on rotation'],
            ['Session index', 'Redis set', 'user:{id}:sessions', '7 days; listing skips dead members'],
            ['Reset and verification tokens', 'Redis', 'pwreset:{sha256}, emailverify:{sha256}', '30 min and 24 h; single use via GETDEL'],
            ['Rate-limit counters', 'Redis', 'ratelimit:{name}:{ip}', '15 min window'],
            ['Access token', 'Browser memory', 'JWT HS256, 15 min', 'Plus a session lookup on every request'],
            ['Refresh token', 'httpOnly cookie', 'JWT HS256 with sessionId, 7 days', 'Single use, rotated'],
          ],
        },
        {
          type: 'p',
          text: "Two stores mean two failure domains and no distributed transaction between them. Every place the code needs both is an ordering decision: Postgres commits first, then Redis. Registration creates the user, an EMAIL account, the OWNER workspace, the membership and the current-workspace pointer in one transaction, and only afterwards creates the verification token and sends the email inside a try and catch, so a vendor failure cannot undo the account. The OAuth reclaim, covered later, revokes sessions after the commit for the same reason: if you revoke first and the transaction then rolls back, you have logged a legitimate user out for nothing.",
        },
        {
          type: 'code',
          lang: 'text',
          source: `Browser (React SPA: access token in memory, refresh token in httpOnly cookie)
   |  HTTPS     static assets: CloudFront + S3      API: ALB directly (NOT behind CloudFront)
   v
ALB --> ECS Fargate task(s)
   Express pipeline, in order:
   helmet > pino-http (request id) > metrics timer > express.json(1mb) > cookies > CORS
     > apiLimiter (300 / 15 min / IP, Redis store) > /health > /metrics (bearer token)
     > /api/auth (public, per-route limiters) > /api/{user,workspace,project,task,member}
       behind authenticate > 404 JSON > errorHandler
   Inside a controller: validate (zod) -> membership lookup -> roleGuard -> service
        |                    |
        |                    +--> Redis (sessions, tokens, counters)
        +--> Postgres on Neon (system of record)`,
          caption: 'The request path from backend/src/app.ts (verified shape). Note the gap: comments in app.ts say the API sits behind CloudFront, but the CloudFront Terraform module deliberately does not route /api. The module is right and the comments are stale.',
        },
        {
          type: 'p',
          text: "Authentication and authorisation are different layers. Authentication (`authenticate` middleware) establishes who: a valid JWT, a live user, a live session. Authorisation decides what that identity may do: `getMemberRoleInWorkspace` then `roleGuard` against the permission map. A 401 means 'I do not know who you are'; a 403 means 'I know you, and no'. The code mixes them for non-members, who get 401 (an e2e test pins it), and the SPA's axios interceptor treats a 401 as an expired token and tries to refresh. 403 or 404 would be correct, and 404 has the added advantage of not revealing that the workspace exists.",
        },
        {
          type: 'p',
          text: "The weakest structural point is that authorisation is a convention. Each controller validates with zod, resolves the caller's role, calls `roleGuard`, then calls the service. Nothing forces a new route to do so, so a route that forgets `roleGuard` is open to any member of the workspace. The service layer scopes queries by `workspace_id`, so there is no cross-tenant leak from that mistake, but the permission check is missing. The structural fix is a route-level `requireWorkspacePermission` middleware that resolves membership once, attaches it, and fails closed if a route declares no permission, plus a generated role-by-route test matrix.",
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Trace of one page reload through every credential',
          text: "On reload the access token is gone (it was only in memory). The SPA calls GET /api/user/current with no token. The ALB forwards it, the global limiter increments a Redis counter, authenticate finds no bearer token and the error handler returns 401. The axios interceptor sees the 401, sets isRefreshing and posts to /auth/refresh with the bare axios instance and credentials, so the httpOnly cookie travels. The refresh limiter increments, the service verifies the refresh JWT, loads the session from Redis and runs the Lua compare-and-rotate. On rotated the server returns a new access token and a new cookie. The interceptor replays the original request with the new header, authenticate verifies the JWT, reads the user from Postgres and the session from Redis, and the response flows back. A cold reload therefore costs one failed call, one refresh, one retry, two Postgres reads and several Redis operations before any real data.",
        },
      ],
    },
    {
      id: 'security',
      title: 'Security end to end',
      blocks: [
        {
          type: 'p',
          text: "Model the system by asset and trust boundary before listing defences. Assets: sessions and credentials, tenant isolation between workspaces, invite codes (which grant membership), reset and verification tokens, the JWT secrets, database and Redis credentials, and the AWS account behind CI. Boundaries: browser to load balancer, the task to Neon and Redis over the internet, and GitHub Actions to AWS through OIDC. Actors: an anonymous visitor, a user in workspace A reaching workspace B, a low-role member escalating, an email squatter, a holder of a stolen refresh token, and anyone with log read access.",
        },
        {
          type: 'table',
          caption: 'A STRIDE pass tied to evidence in the repo, with the honest residual.',
          head: ['Threat', 'Mitigation in code', 'Residual'],
          rows: [
            ['Spoofing', 'bcrypt, same 401 and a dummy-hash compare for unknown email, OAuth state cookie, verified-email-only linking', 'No PKCE, no MFA'],
            ['Tampering', 'HS256 with algorithms and audience pinned on verify, zod on every body and param', 'Shared secret; rotating it logs everyone out'],
            ['Repudiation', 'Request id on every log line', 'No audit log of mutations'],
            ['Information disclosure', 'pino redaction, reset URLs never logged, production errors hide messages, Swagger off in production', 'Search wildcards unescaped (correctness, not injection)'],
            ['Denial of service', '1 MB body limit, Redis-backed limiters, bcrypt cost 10', 'One IP is one bucket; pool queue has no timeout'],
            ['Elevation of privilege', 'roleGuard, OWNER-only role changes, 128-bit invite codes, unique (workspace, user)', 'Authorisation by convention'],
          ],
        },
        {
          type: 'p',
          text: "The token design splits credentials by what each can be abused for. XSS (injected script) can read anything JavaScript can read, so a token in `localStorage` is stolen by one script. An httpOnly cookie cannot be read by script but is sent automatically, which is the CSRF risk (a forged cross-site request riding on your cookie). So the access token lives only in memory (a Zustand store) and travels in an `Authorization` header, which a forged request cannot set, and expires in 15 minutes. The refresh token is httpOnly, `Secure` outside development and `SameSite=Lax`, and only one endpoint accepts it, which returns a new access token to whoever can read the response; CORS stops a foreign origin from reading it. Residual risk: XSS can still act as the user in the page.",
        },
        {
          type: 'p',
          text: "Be honest about `SameSite=Lax` and topology. The SPA is on CloudFront and the API is directly on the ALB. If those are different registrable sites, a Lax cookie is not sent on the cross-site call to the refresh endpoint and refresh would fail; it works when both live under one registrable domain. This was inferred from the code and the Terraform module, not verified on a live deployment, and it is exactly what a post-deploy Playwright or curl smoke test would settle.",
        },
        {
          type: 'p',
          text: "Now the strongest security story: pre-account takeover. An attacker registers a password account with the victim's email (registration does not prove ownership; email verification is advisory). Later the victim clicks 'Sign in with Google' with that address. The original code saw the email existed and linked the Google identity to it. The victim believes they own the account, but the attacker still has the password and any live sessions. The fix has an earlier guard (refuse to link if the provider does not assert a verified email) and a new case: when the provider does verify but the local account's email was never verified, null the password hash and mark the email verified inside the transaction, then revoke all sessions after the commit.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `if (!user.isEmailVerified) {
  const [reclaimed] = await tx
    .update(users)
    .set({ passwordHash: null, isEmailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  user = reclaimed;
  reclaimedUnverifiedAccount = true;
}
// ...transaction commits, then:
// await invalidateAllSessionsForUser(user.id)`,
          caption: 'backend/src/services/auth.service.ts:237-250 (verified). In the source review this change and its three integration tests were uncommitted in the working tree.',
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the pre-hijacking research recommends',
          text: "Microsoft's Security Response Center describes five pre-hijacking attack types from a USENIX Security 2022 study, including the classic-federated merge used here. Its mitigation for the merge is that the service must ensure the user currently controls both accounts, for example by requiring the password or a reset for the existing classic account before merging, and for unexpired sessions it recommends signing out all other sessions and invalidating other tokens on a password reset. AstriX takes a related but different route: it neutralises the unverified classic credential (null password, all sessions revoked) when a verified federated identity arrives. Say that it is a variant of the recommended defence, not the same control, and that MFA and a link notification are still missing.",
        },
        {
          type: 'p',
          text: "Logs are the other classic leak. `pino-http` logged request and response headers by default, so Authorization, Cookie and Set-Cookie went to CloudWatch, and the email fallback logged full reset URLs containing live tokens. The fix redacts those headers, never logs the link, and validates `x-request-id` against a safe pattern, generating a UUID otherwise, which stops an attacker forging log lines with an embedded newline. Each fix has a test that captures real output. Pino's redaction paths use dot notation, and a key with a hyphen needs brackets, so the `set-cookie` path is written with brackets; the default replacement text is `[Redacted]`.",
        },
        {
          type: 'p',
          text: "Rate limiting deserves one line of numbers. The auth limiter counts failed attempts only (`skipSuccessfulRequests`), five per fifteen minutes per IP, so thirty people behind one office address share that budget and a few typos from several people can lock the whole office out. The fix is a different key: authenticated routes by user id, login by the pair of IP and target email, with soft delays rather than a hard lock because a hard per-email lock lets an attacker lock a victim out on purpose.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The honest security weak points',
          text: "In order: transport and environment (the ALB certificate story, one environment which is production, no WAF), authorisation by convention, no MFA, no audit log, tag-pinned third-party Actions (a tag is mutable, a commit SHA is not), and a mutable latest image tag. Application-layer fixes (log redaction, takeover, rotation, constraints, dependency patches) are real, but the biggest unresolved risk is infrastructure, so lead with that.",
        },
      ],
    },
    {
      id: 'reliability',
      title: 'Reliability: failures, health checks and deploys',
      blocks: [
        {
          type: 'p',
          text: "Reliability questions are answered fastest from a failure matrix: for each thing that can fail, what does the code do, what does the user see, and what is the gap. Build it from the code, not from instinct, because several outcomes here are non-obvious.",
        },
        {
          type: 'table',
          caption: 'Failure matrix from the source review (condensed).',
          head: ['Failure', 'What the code does', 'Effect', 'Gap'],
          rows: [
            ['Redis unreachable', 'ioredis retries each command up to 3 times; the limiter store blocks traffic by default; authenticate needs the session', 'Essentially the whole API returns 5xx, including login', 'No degraded mode; /health returns 503'],
            ['Postgres unreachable at boot', 'SELECT 1, log, exit 1', 'Task never listens; ECS restarts it', 'Crash loop until the database returns'],
            ['Idle Postgres connection reset', 'Pool created with no error listener', 'An unhandled pool error can crash the process', 'Add pool.on error, timeouts'],
            ['Pool exhausted', 'max 15 per task, no connection timeout', 'Requests queue until the client gives up', 'Plan item 13'],
            ['Bad deploy that cannot boot', 'Fail-fast config exits non-zero', 'Circuit breaker rolls back', 'Logic bugs pass health checks'],
            ['Bad migration', 'One-off task before update-service', 'Old version keeps serving', 'Old tasks must tolerate the new schema'],
            ['AZ outage', 'Two AZs and an ALB', 'Tasks fine', 'Single NAT Gateway in one AZ'],
          ],
        },
        {
          type: 'p',
          text: "Walk the Redis outage precisely, because it contains a trap. The first middleware to touch Redis is the global limiter. The express-rate-limit readme documents `passOnStoreError`: allow or block traffic if the store becomes unavailable, and the default is false, so it blocks. Requests return a 500 before they reach any route. Even with the limiter bypassed, `authenticate` needs the session hash, and login creates its session in Redis. The ioredis retries add latency before the failure.",
        },
        {
          type: 'p',
          text: "Then the amplifier. One `/health` endpoint pings Postgres and Redis and returns 200 OK or 503 DEGRADED. The ALB target group uses it, and so does the container-level health check in the task definition, which runs every 30 seconds with three retries. When Redis fails, `/health` returns 503, the container check fails three times, and ECS stops and replaces the container. The replacement cannot reach Redis either, so a dependency outage becomes task churn across the whole fleet on top of the outage. That is the classic conflation of liveness (should the orchestrator kill me) with readiness (should the load balancer send me traffic).",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: how long until ECS kills a healthy-but-isolated task',
          text: "The container check runs every 30 s and the task is marked unhealthy after 3 consecutive failed checks. If Redis dies at time 0, the first check to see it fails somewhere between 0 and 30 s later; the next two fail 30 s and 60 s after that. So the container is declared unhealthy between 60 and 90 s after the outage starts, which is the source's figure of roughly 90 s as the worst case. ECS then stops it and starts a replacement. The start period is 60 s, and failures inside it do not count, so the replacement gets a grace minute before its own failing checks begin to count, then needs three more failed checks: another 60 to 90 s. Per replacement cycle that is about 2 to 2.5 minutes of churn while Redis is still down. If both tasks are replaced at the same moment there are briefly zero healthy targets, and the ALB, per the AWS documentation, fails open when every target is unhealthy, so it keeps sending traffic to tasks that return 5xx.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `// Liveness: the process is up. Used by the container health check.
app.get("/health/live", (_req, res) => {
  res.status(200).json({ status: "OK" });
});

// Readiness: dependencies are reachable. Used by the ALB target group.
app.get("/health/ready", async (_req, res) => {
  const [pg, redis] = await Promise.allSettled([db.execute("SELECT 1"), redisClient.ping()]);
  const ok = pg.status === "fulfilled" && redis.status === "fulfilled";
  res.status(ok ? 200 : 503).json({ status: ok ? "OK" : "DEGRADED" });
});`,
          caption: 'Schematic of plan item 12 (not implemented in the source). A production version also needs its own timeout so a hung database does not hang the probe.',
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the AWS and library docs add',
          text: "The AWS Application Load Balancer documentation states that if a target group contains only unhealthy targets, the load balancer routes requests to all of them regardless of health, so it fails open. It lists defaults of a 30 s interval, healthy threshold 5 and unhealthy threshold 2 for instance and IP targets; this repo overrides those to 2 healthy and 3 unhealthy. The ECS task definition docs give 30 s as the default stopTimeout (maximum 120 s), which is longer than the app's 10 s forced exit, so the app leaves first. These are worth knowing as numbers because interviewers ask follow-ups on them.",
        },
        {
          type: 'p',
          text: "The Postgres side has a second trap, one that the source review flagged and that checking the library changes. The node-postgres docs say idle clients in a pool can emit errors when the backend goes down, and without an `error` listener on the pool the emitted event can crash the process; `connectionTimeoutMillis` defaults to 0 (no timeout) and `maxLifetimeSeconds` is disabled by default. AstriX sets only `max` and `min`. So a failover can crash tasks, which ECS replaces, and a pool with no timeout lets waiters queue forever.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,
  min: config.PG_MIN_POOL_SIZE,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
  maxLifetimeSeconds: 600,
});
pool.on("error", (err) => logger.error({ err }, "idle pg client error"));

export const db = drizzle(pool, { schema });`,
          caption: 'Proposed hardening. The numbers are illustrative; tune them from the pool gauges. The repo today sets only max and min and has no listener.',
        },
        {
          type: 'p',
          text: "Deploys have their own failure modes, and it helps to separate three problems that people lump together: detecting a bad release, getting back, and keeping the schema compatible. Before deploy the pipeline runs lint, coverage-gated tests, an image scan and a migration task that must exit zero. During rollout ECS does a rolling update (100 percent minimum healthy, 200 percent maximum) with a deployment circuit breaker that rolls back if new tasks cannot become healthy. That covers a task that crashes on boot, including the fail-fast production config. It does not cover a logic bug that passes health checks; for that the repo has only alarms on target 5xx and unhealthy hosts, so a human notices, and recovery is a manual rollback workflow that takes a commit SHA. There is no post-deploy smoke test: the workflow stops at 'deployment complete'.",
        },
        {
          type: 'code',
          lang: 'bash',
          source: `#!/usr/bin/env bash
# Schematic post-deploy smoke test (not in the repo). Run after: aws ecs wait services-stable
set -euo pipefail
BASE="\${SMOKE_BASE_URL:-http://localhost:8000}"

curl -fsS "$BASE/health" > /dev/null

TOKEN=$(curl -fsS -c jar.txt -X POST "$BASE/api/auth/login" \\
  -H 'content-type: application/json' \\
  -d "{\\"email\\":\\"$SMOKE_EMAIL\\",\\"password\\":\\"$SMOKE_PASSWORD\\"}" | jq -r .access_token)

curl -fsS "$BASE/api/user/current" -H "authorization: Bearer $TOKEN" > /dev/null
curl -fsS -b jar.txt -c jar.txt -X POST "$BASE/api/auth/refresh" > /dev/null
echo "smoke ok"`,
          caption: 'Four checks: dependencies connected, login works, an authenticated read works, and the cookie-based refresh round trip works. A failure should trigger the rollback workflow. It needs a dedicated synthetic user whose credentials live in SSM.',
        },
        {
          type: 'p',
          text: "Migrations run as a one-off ECS task before the service update, so old tasks keep serving against the new schema during the rollout. That means every migration must be backward compatible: expand first (add a nullable column, add an index), switch code to the new shape, and contract later (drop the old column). A rename is therefore three releases: add the new column and write both, read the new one, then stop writing and drop the old. Nothing in the pipeline enforces this mechanically, so it is discipline. The source suggests a linter for unsafe DDL; check the tool before naming one.",
        },
        {
          type: 'code',
          lang: 'sql',
          source: `-- Schematic dedupe-then-index. The real file is 0003_restore_unique_constraints.sql.
-- Creating a UNIQUE index over existing duplicates aborts, so make duplicates distinct first.
UPDATE tasks t
SET task_code = t.task_code || '-' || left(t.id::text, 8)
FROM (
  SELECT id, row_number() OVER (PARTITION BY task_code ORDER BY created_at) AS rn
  FROM tasks
) d
WHERE t.id = d.id AND d.rn > 1;

CREATE UNIQUE INDEX tasks_task_code_idx ON tasks (task_code);`,
          caption: 'Keep the oldest value and suffix later duplicates. For a very large table you would build the index with CREATE INDEX CONCURRENTLY instead, outside a transaction.',
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the Postgres docs say about building indexes online',
          text: "The PostgreSQL CREATE INDEX documentation says a normal build locks out writes (but not reads) until it finishes, while CONCURRENTLY avoids blocking writes at the cost of two table scans and waiting for existing transactions. It states that CREATE INDEX CONCURRENTLY cannot run inside a transaction block, and that if the build fails, for example from a uniqueness violation, it leaves an INVALID index that must be dropped and retried. That is why a migration runner that wraps each file in a transaction needs a special mode for it.",
        },
        {
          type: 'p',
          text: "One more finding, from checking the library rather than trusting the review. `joinWorkspaceByInviteService` is protected by a unique index on workspace and user, and it also catches the Postgres unique-violation code `23505` to turn a lost race into a friendly 400. The catch reads a `code` property off the thrown error. Drizzle ORM 0.44 introduced a `DrizzleQueryError` that wraps errors from database drivers, and the installed 0.45.2 `errors.js` shows the wrapper has `query`, `params` and `cause` but no `code`. The original node-postgres error, which carries `23505`, is on `cause`. So the catch may never match and the loser of the race may see an opaque 500. Data stays safe, because the index still keeps one row, but the response is wrong. This was inferred from reading the installed library and the Drizzle changelog; it was not run, because the repo was read-only. The existing concurrent-join test cannot settle it: it asserts one success and one `BadRequestException`, but the second call may have been stopped by the earlier already-a-member select instead of the insert.",
        },
        {
          type: 'code',
          lang: 'typescript',
          source: `const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: string; cause?: { code?: string } } | undefined
  return (e && e.cause && e.cause.code === "23505") || (e && e.code === "23505") || false
}

try {
  await db.insert(workspaceMembers).values({ userId, workspaceId: workspace.id, roleId: role.id })
} catch (error) {
  if (isUniqueViolation(error)) {
    throw new BadRequestException("You are already a member of this workspace")
  }
  throw error
}`,
          caption: 'Proposed fix: read the code from cause as well as from the top-level error, in one helper used by every service (register has the same race on the email index). Write the failing test first, forcing the insert path.',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Say what you ran and what you only read',
          text: "The source review states plainly that it read the tests and did not run them, and that coverage was configured but not measured. Keep that discipline. 'The tests pass' is a claim you can make only if you ran them and read the output. 'The suite asserts X' is a claim you can make from reading. In the interview the difference between the two sentences is the difference between credible and caught out.",
        },
      ],
    },
    {
      id: 'performance-cost',
      title: 'Performance, cost and scale, with arithmetic',
      blocks: [
        {
          type: 'p',
          text: "Performance answers should start with a measurement plan, because the repo contains suspects but little evidence. From reading the request path: every authenticated request runs `authenticateAccessTokenService`, a Postgres select on the user and then a Redis `HGETALL` for the session, awaited in sequence. The controller then runs `getMemberRoleInWorkspace`, two more sequential Postgres queries (workspace exists, then membership joined to roles). An ordinary read is therefore about four round trips, two of them to a remote Neon host, before the real query. The task list adds a second `count(*)` query after the rows query, left joins, and `ILIKE '%keyword%'`, whose leading wildcard cannot use a btree. Login and register are dominated by bcrypt at cost 10, and `bcryptjs` is pure JavaScript, so hashing competes with request handling for the main thread.",
        },
        {
          type: 'p',
          text: "To prove which suspect matters, use what exists: the `http_request_duration_seconds` histogram (labelled by route pattern to bound cardinality), the `pg_pool_waiting_count` gauge, default event-loop lag metrics, and `EXPLAIN ANALYZE` on the suspect queries (a script that seeds 500 tasks and runs it exists). The queued fixes are parallelising the user and session lookups, merging the membership checks, running rows and count with `Promise.all`, a `pg_trgm` index on the title and a debounced client search. None is applied in the source tree, so describe them as planned.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: a back-of-the-envelope capacity estimate',
          text: "State assumptions loudly; the repo has no production traffic data. Assume 10,000 daily active users making 100 API calls a day each: 1,000,000 requests per day, divided by 86,400 seconds is about 11.6 per second on average. Take a peak of 10 times the average: about 116, call it 120 requests per second. Each request costs about 4 to 5 database round trips (user, workspace, membership, the work; the session read is Redis), so about 480 to 600 queries per second at peak. One pooled connection runs one query at a time. If each round trip takes 20 ms (an assumption; a cross-region hop to Neon could be more), one connection handles 1000 / 20 = 50 queries per second, and a pool of 15 handles about 750. One task therefore roughly covers the peak, and the repo runs two. The lesson is that database round-trip time multiplies with the number of sequential queries per request, so co-locating compute with the database and cutting round trips come before any exotic fix. Login is separate: bcrypt at cost 10 can take tens to a hundred milliseconds of CPU per hash on pure JavaScript (an estimate to benchmark), so a few logins per second can saturate a half-vCPU task.",
        },
        {
          type: 'p',
          text: "Now 100 times that load. Reason from the request path and name limits with their arithmetic. The Postgres connection budget: each task holds up to 15 connections and autoscaling allows up to four tasks by default, so 15 x 4 = 60 connections against a managed tier that may allow far fewer, and with no connection timeout waiters queue forever. Then bcrypt CPU, then the single-IP limiter shared by an office, then the task list scan. The fix order follows evidence: a pooler in front of Postgres (Neon's pooled endpoint or PgBouncer), pool timeouts and `statement_timeout`, parallel lookups, `pg_trgm`, cached membership with invalidation on write, and read replicas last. Do not shard: workspace is a natural tenant key, but a single primary with replicas is plenty until you have numbers.",
        },
        {
          type: 'table',
          caption: 'Scaling facts and the inconsistencies worth volunteering (module defaults, dev environment).',
          head: ['Item', 'Value', 'Comment'],
          rows: [
            ['Task size', '512 CPU units (0.5 vCPU), 1024 MB', 'bcrypt-heavy paths saturate it first'],
            ['Desired / min / max tasks', '2 / 1 / 4', 'Desired is ignored after create; autoscaling can scale in to 1, a single point of failure'],
            ['Scaling targets', 'CPU 70, memory 80; scale-in cooldown 300 s, scale-out 60 s', 'Node heap does not shrink promptly, so memory is a poor signal'],
            ['Pool', 'max 15, min 2, no connection timeout', '15 x 4 = 60 connections at max scale'],
            ['Redis', 'One external node, fails closed', 'Single point of failure; replication is the first resilience upgrade'],
            ['Body limit and shutdown', '1 MB; force exit after 10 s', 'ALB deregistration delay is 30 s'],
          ],
        },
        {
          type: 'p',
          text: "Cost: reason from Terraform defaults, not from a bill, because the repo has no cost report. Fixed costs are the NAT Gateway (the repo's own comment says about 32 dollars a month plus data), the ALB and Fargate tasks at 512 CPU and 1024 MB with a desired count of two. CloudFront and S3 are usage-based and small for a static SPA. Neon and the external Redis are not in this Terraform. The guardrail is an AWS Budget alerting at 80 percent forecast and 100 percent actual. Levers already present: a single NAT, a Fargate Spot weight variable, log retention and ECR lifecycle variables. The likely waste is the NAT for a workload whose outbound targets are Neon, Redis, Resend and Google, but putting tasks in public subnets is a security trade to defer. Never state a monthly total.",
        },
        {
          type: 'p',
          text: "Caching has a cost too, and the answer is invalidation. Cache membership and role under a key made of workspace and user with a 30 to 60 second TTL, and delete it explicitly in the role-change, remove-member and leave-workspace paths. Stale authorisation is unacceptable for a removal, so invalidate on write and treat the TTL as a backstop. A `cacheAside` helper exists and is tested but nothing calls it, so never say there is a cache layer. As written it has no single-flight protection, so a hot key expiring sends every concurrent request to the database (a stampede); add jittered TTLs and per-key request coalescing.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the express-rate-limit and node-postgres docs imply for scale',
          text: "The express-rate-limit readme documents keyGenerator (it defaults to the IP address), so changing the key to a user id or an IP plus email pair is a supported option rather than a hack. The node-postgres docs describe pool sizing knobs, idle timeout (default 10 s) and the lifetime limit as the tools for recycling connections. Both support the same conclusion: the shared-NAT and pool-exhaustion problems are configuration problems with documented levers, and your answer should name the lever.",
        },
      ],
    },
    {
      id: 'story-and-stories',
      title: 'The production-readiness branch and your behavioural stories',
      blocks: [
        {
          type: 'p',
          text: "The cross-layer round usually ends with 'tell me about a time'. This repo hands you stories with evidence, because the history is on one branch, `fix/production-readiness`, started from a four-reviewer audit (staff engineer, security, QA, performance) of the repo right after the Mongo-to-Postgres port. The plan turned findings into a priority table with one commit per item and a stated verification for each. Prioritisation was by blast radius and by whether the problem would fail silently.",
        },
        {
          type: 'table',
          caption: 'What shipped, from the commit history (items 9 and 11 were uncommitted in the working tree at the time of the source).',
          head: ['Commit', 'What and why'],
          rows: [
            ['ff3611f', 'Redact Authorization, Cookie and Set-Cookie; never log reset or verify URLs; validate x-request-id'],
            ['17f29d2', 'Fail-fast production config: refuse to boot with missing, localhost or CHANGE_ME values'],
            ['57d744a', 'Restore UNIQUE on invite_code, task_code and (provider, provider_id); 128-bit invite codes and 48-bit task codes; lowercase emails; indexes; dedupe migration'],
            ['d07170d', 'Deploy gating: own verify job, SHA tag, ECR scan, then latest; one-off migration task; drift check in PR'],
            ['93ad584 and 9ed81d7', 'Dependency patches: backend 22 down to 3 moderate, client 18 down to 0 in production deps'],
            ['6c162d2 and a324fe3', 'Client aligned to the Postgres response shapes; members endpoint returns assignable roles'],
            ['80a5545', 'Backend contract tests'],
          ],
        },
        {
          type: 'p',
          text: "Rank the fixes by silent damage rather than drama. The restored unique constraints come first: a leak needs an attacker, silent integrity loss needs nobody. The Drizzle port had dropped UNIQUE on three columns; task codes were three hex characters, so duplicates were being stored quietly. The fix widens the codes (128-bit invite codes via 16 random bytes in hex; 48-bit task codes), and the migration deduplicates before it builds the indexes, because a unique index over duplicates fails mid-deploy. The code comment estimates a 50 percent collision chance only around 16 million tasks at 48 bits, and the unique index turns the residual risk into an error. One gap: no retry exists on a task-code collision.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: collision odds for a 48-bit code',
          text: "The birthday approximation says the number of items before a collision has about even odds is roughly 1.18 x sqrt(N) where N is the number of possible values. For a 48-bit code N = 2^48, so sqrt(N) = 2^24 = 16,777,216, and 1.18 x 16.8 million is about 19.8 million. The source comment says roughly 16 million for a 50 percent chance, which is the same order of magnitude (it uses the sqrt(N) rule of thumb). A 12-bit (three hex digit) code has N = 4096, so sqrt(N) = 64 and about 75 tasks give even odds, which is why duplicates were appearing. This is standard probability, not a measurement of AstriX.",
        },
        {
          type: 'p',
          text: "Keep the status honest. Committed on the branch: logging, production config, constraints, deploy gating, dependency patches, contract tests. Uncommitted at the time of the source, with tests: the OAuth reclaim, atomic refresh rotation, the session-index TTL and superseding older reset tokens. Not done: split health endpoints, pool timeouts and parallel lookups, search indexing, CSP and HSTS, ECS minimum 2, the authorisation matrix tests, a real domain and certificate, WAF and staging. The progress file only tracked the interview-guide task, so the production-readiness state is recoverable only from git history and the plan; call that a process gap.",
        },
        {
          type: 'table',
          caption: 'Claims you must not make, and what to say instead (each checked against the repo in the source review).',
          head: ['Tempting claim', 'Why it is wrong', 'Say instead'],
          rows: [
            ['Refresh rotation is atomic and shipped', 'The Lua change and its tests were uncommitted', 'Implemented with concurrent tests; pending merge'],
            ['The tests passed or coverage is N percent', 'Read, not run; gate configured, not measured', 'Written and wired into CI; I have not quoted a measured figure'],
            ['CloudFront fronts the API', 'The module is frontend-only', 'SPA via CloudFront, API directly behind the ALB'],
            ['Health checks are split', 'One /health does both', 'Planned, not done'],
            ['There is a cache layer', 'cacheAside exists, nothing calls it', 'A tested helper exists; nothing uses it yet'],
            ['Non-members get 403', 'They get 401, pinned by an e2e test', '401 today; 403 or 404 would be correct'],
            ['There is a staging environment', 'Only dev exists and it is live', 'One environment; a second is deferred'],
            ['Frontend has E2E and coverage gates', '22 component test files only', 'Component tests; Playwright is planned'],
            ['The load test gives capacity numbers', 'The README says it does not', 'It is a regression load test'],
          ],
        },
        {
          type: 'p',
          text: "Shape each story as Situation, Task, Action, Result in under two minutes, and end with what is still open. The repo is a solo project, so frame conflicts as trade-offs and as disagreements between a spec and reality. Five stories are ready. Contract drift (a bug your tests did not catch). Secrets in logs (a security issue you found). Lost unique constraints (a data integrity risk nobody reported). Deploy gating (a delivery improvement). Atomic refresh rotation (a hard trade-off, with the caveat about status). A sixth, the dependency clean-up, replaced native bcrypt with bcryptjs (same hash format, no native build, but slower pure-JavaScript hashing on the main thread), moved zod 3 to 4 after checking for v3-only APIs, and ended with a stated accepted risk of three moderate findings through the Swagger generator, docs being off in production.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Questions worth asking the interviewer',
          text: "Ask what your own lessons taught you: their stance on tests against real dependencies versus mocks and how long a pull request suite can run before engineers route around it; whether they use server-bound sessions or short-lived stateless tokens; whether staging has production-shaped data and what gates promotion; how migration safety is enforced during rolling deploys; their SLOs and which alerts page a human; how they detect contract drift between front end and back end; and what their last incident changed in the system rather than only in the code.",
        },
      ],
    },
    {
      id: 'checklist',
      title: 'Checklist, weakest points and where to go next',
      blocks: [
        {
          type: 'p',
          text: "The final section is a ranked list you can recite and a checklist for when you build a suite like this yourself. Rank weakest points by user impact times likelihood, divided by effort, and give each one its evidence.",
        },
        {
          type: 'table',
          caption: 'Weakest points in order (condensed from the source review; every item has evidence in the repo).',
          head: ['#', 'Weakness', 'Fix', 'Effort'],
          rows: [
            ['1', 'Transport and environment: certificate story, one environment that is production, API on another origin from the SPA', 'Domain and certificate, redirect to HTTPS, one site, second environment', 'Medium, needs money'],
            ['2', 'Redis outage takes the API down and the shared health check amplifies it', 'Split live and ready, passOnStoreError on the general limiter, replicated Redis', 'Small for the split'],
            ['3', 'Pool has no error handler and no timeouts', 'pool.on error, connectionTimeoutMillis, statement_timeout, maxLifetimeSeconds', 'Small'],
            ['4', 'Authorisation by convention', 'Route-level permission middleware, generated role-by-route matrix', 'Medium'],
            ['5', 'Tab refresh race and a two-step token store', 'Grace window, cross-tab lock, reuse metric, one script for storeToken', 'Medium'],
            ['6', 'No audit log, tracing, error tracking or scraper for /metrics', 'Append-only activity table, error tracking, tracing, a scraper', 'Medium to large'],
            ['7', 'Per-request latency stack', 'Parallelise lookups, merge membership checks, pg_trgm, cached membership', 'Small to medium'],
            ['8', 'Deploy path: mutable latest, no smoke test, critical-only gate, tag-pinned actions', 'Task definition revision per release, smoke test, SHA pinning', 'Medium'],
            ['9', 'Non-transactional multi-write, register race, probable FK failure when deleting an account that authored tasks elsewhere', 'Transactions, map unique violations (read cause), nullable authorship', 'Small'],
            ['10', 'Test suite structure: one config for everything, sleeps, no browser E2E, frontend ungated, overclaiming tests', 'Vitest projects, injected clock, Playwright smoke, client coverage threshold', 'Medium'],
          ],
        },
        {
          type: 'p',
          text: "If asked what you would do in two weeks: the half-day items first (pool listener and timeouts, the health split, a transaction around the multi-write service, correct unique-violation mapping, escaping search wildcards, a constant-time comparison for the metrics token, labelling unmatched routes), then the items that need decisions and money with the owner, then the structural work, protected by tests written first. The probable account-deletion failure follows the same pattern: the schema shows `tasks.created_by` and `projects.created_by` as not-null foreign keys with no ON DELETE action, so deleting a user who authored rows in someone else's workspace probably rolls back with a 500, and the existing test only creates tasks authored by the owner. It is an inference; write the failing test first.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Run real Postgres and Redis for anything whose semantics you rely on, and mock only boundaries you do not own. A mock is a claim about another system, so something must check the claim.',
            'Prove atomicity against the real server with concurrent tests, and say what the test does and does not prove (one socket, serial execution, the script as the unit).',
            'Coverage is a floor of executed code. A test whose name promises more than it asserts is a trust bug, and mutation testing is how you find it.',
            'Walk every failure from the first middleware that touches the dependency to the orchestrator, and look for a safety mechanism that amplifies the outage (the shared health check).',
            'Say what you ran, what you only read and what is still uncommitted. Name the weak point before the interviewer does.',
          ],
        },
        {
          type: 'p',
          text: "Where to go next. Split the Vitest config into unit and integration projects and measure the speed-up. Add the degraded-dependency tests by stopping the Redis container mid-test. Write the failing test for the Drizzle error wrapping and the account-deletion foreign key before changing any code. Add a small Playwright smoke test, run after deploy, that exercises the cookie refresh path in a real browser. Then run Stryker on the auth service and the Redis services and read the surviving mutants as your honest coverage number.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Playwright as the missing browser layer',
          text: "Playwright's webServer option starts a local server before the tests, polls a url until it responds, and with reuseExistingServer set to false outside CI it reuses a running server locally but starts a fresh one in CI; baseURL lets tests use relative paths. For AstriX the same smoke test can run against a local stack on a pull request and against the real environment after deploy, which is the check that would settle the SameSite and CORS question without arguing from the code.",
        },
      ],
    },
  ],
  sources: [
    { title: 'Vitest: globalSetup', url: 'https://vitest.dev/config/globalsetup', note: 'Opened. Setup runs before workers are created and only if tests are queued; a default export can return a teardown; tests cannot read globals from setup.' },
    { title: 'Vitest: fileParallelism', url: 'https://vitest.dev/config/fileparallelism', note: 'Opened. Setting it to false forces maxWorkers to 1 and does not affect tests within one file.' },
    { title: 'Vitest: projects', url: 'https://vitest.dev/guide/projects', note: 'Opened. Inline projects, unique names, and the note that the root globalSetup is not inherited by inline projects.' },
    { title: 'Vitest: vi API', url: 'https://vitest.dev/api/vi.html', note: 'Opened. vi.hoisted, vi.mock versus vi.doMock hoisting, vi.resetModules, restoreAllMocks semantics.' },
    { title: 'Testcontainers for Node: PostgreSQL module', url: 'https://node.testcontainers.org/modules/postgresql/', note: 'Opened. Package name, PostgreSqlContainer usage and getConnectionUri().' },
    { title: 'supertest README', url: 'https://github.com/ladjs/supertest', note: 'Opened. Accepts an http.Server or an Express app and binds an ephemeral port if not already listening.' },
    { title: 'Redis: Scripting with Lua', url: 'https://redis.io/docs/latest/develop/programmability/eval-intro/', note: 'Opened. Atomic script execution, KEYS versus ARGV, script cache, and the pipelining caveat about interleaved commands.' },
    { title: 'express-rate-limit README', url: 'https://github.com/express-rate-limit/express-rate-limit/blob/main/readme.md', note: 'Opened. passOnStoreError default false, skipSuccessfulRequests, keyGenerator defaults to IP. The repo sets standardHeaders true; the v8 readme lists draft-6, draft-7 and draft-8, so confirm what true maps to.' },
    { title: 'node-postgres: Pool', url: 'https://node-postgres.com/apis/pool', note: 'Opened. Idle client error event and the crash warning, connectionTimeoutMillis default 0, idleTimeoutMillis default 10000, maxLifetimeSeconds.' },
    { title: 'Drizzle ORM 0.44.0 changelog', url: 'https://github.com/drizzle-team/drizzle-orm/blob/main/changelogs/drizzle-orm/0.44.0.md', note: 'Opened. Introduces DrizzleQueryError wrapping all driver errors. The cause property was read from the installed 0.45.2 errors module and the Drizzle source via Context7, not from this page.' },
    { title: 'PostgreSQL: CREATE INDEX', url: 'https://www.postgresql.org/docs/current/sql-createindex.html', note: 'Opened. CONCURRENTLY locking behaviour, not allowed inside a transaction block, invalid index after a failed build.' },
    { title: 'Grafana k6: shared-iterations executor', url: 'https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/shared-iterations/', note: 'Opened. Iterations are shared between VUs and not guaranteed to be evenly distributed.' },
    { title: 'Grafana k6: test lifecycle', url: 'https://grafana.com/docs/k6/latest/using-k6/test-lifecycle/', note: 'Opened. teardown is not called if setup ends abnormally; setup data must be JSON-compatible.' },
    { title: 'AWS: Application Load Balancer target group health checks', url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html', note: 'Opened. Fail-open when all targets are unhealthy, and default threshold and interval values.' },
    { title: 'AWS: Amazon ECS task definition parameters for Fargate', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html', note: 'Opened (large page). stopTimeout default 30 seconds, maximum 120.' },
    { title: 'jsonwebtoken README', url: 'https://github.com/auth0/node-jsonwebtoken', note: 'Opened. iat, exp and nbf are NumericDate (seconds), clockTimestamp verify option, algorithms allow-list.' },
    { title: 'pino: redaction', url: 'https://github.com/pinojs/pino/blob/main/docs/redaction.md', note: 'Opened. Hyphenated keys need bracket notation; default censor is [Redacted].' },
    { title: 'Microsoft MSRC: pre-hijacking attacks', url: 'https://www.microsoft.com/en-us/msrc/blog/2022/05/pre-hijacking-attacks', note: 'Opened. Five attack types; mitigation for the classic-federated merge and for unexpired sessions.' },
    { title: 'Playwright: webServer', url: 'https://playwright.dev/docs/test-webserver', note: 'Opened. command, url, reuseExistingServer and baseURL options.' },
  ],
}
