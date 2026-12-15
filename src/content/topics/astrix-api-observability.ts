import type { Topic } from '../schema'

// Source: AstriX interview guide 03 (backend API layer and observability), spot-checked against the repo
// (backend/src/app.ts, index.ts, middlewares/, utils/{logger,metrics,request-id,rate-limiter}.ts).
// Corrections made while checking are called out in keyPoints or explanations as "Correction:".
export const topic: Topic = {
  slug: 'astrix-api-observability',
  number: 51,
  title: 'AstriX 3: API layer and observability',
  tier: 'Projects',
  emoji: '📡',
  blurb: 'The Express middleware pipeline, validation, error handling, logging, metrics and health checks.',
  chains: [
    // ---------------------------------------------------------------- 1
    {
      id: 'aapi-pipeline',
      title: 'The request pipeline, in order',
      level: 'core',
      setup:
        'AstriX is a single Express 4 process behind an ALB. Your interviewer has the app.ts open and wants to hear why every middleware sits where it does.',
      steps: [
        {
          id: 'aapi-pipeline-1',
          kind: 'open',
          interviewer:
            'Walk me through what happens from the moment a request reaches your API until the response leaves, and why the middleware is in that order.',
          modelAnswer:
            "The ALB forwards to an Express 4 process, and in Express the registration order is the behaviour. First helmet, so even errors and 429s carry security headers. Second pino-http, which creates a per-request logger and a request ID, so everything after it can log with correlation. Third a small metrics middleware that bumps an in-flight gauge and starts a histogram timer. Then express.json with an explicit 1 MB limit, cookie-parser because the refresh token is a cookie, then CORS with an allow-list.\n\nAfter that the Redis-backed global rate limiter, then docs outside production, /health, /metrics, and the routers. Protected routers are mounted with authenticate in front, so a new route can't be accidentally public. Last, a JSON 404 and one four-argument error handler.\n\nIf pushed: the one thing I'd change is that CORS sits below the body parser, so a malformed-JSON 400 comes back without CORS headers and the browser shows an opaque error.",
          keyPoints: [
            'Order: trust proxy, helmet, pino-http, metrics, json (1 MB), cookies, cors, apiLimiter, docs, /health, /metrics, routers, 404, errorHandler',
            'Helmet and logging first so every response, including errors, is covered',
            'authenticate is applied per router mount, so new routes are protected by default',
            'Names the CORS-below-body-parser flaw before being asked',
          ],
          code: {
            lang: 'typescript',
            caption: 'Condensed from backend/src/app.ts (lines 40-222). Registration order is execution order.',
            source: `app.set("trust proxy", 1);
app.use(helmet());
app.use(pinoHttp({ logger, genReqId }));
app.use(metricsMiddleware);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(apiLimiter);
app.get("/health", healthHandler);
app.get("/metrics", metricsHandler);
app.use("/api/auth", authRoutes);
app.use("/api/task", authenticate, taskRoutes);
app.use(notFoundHandler);
app.use(errorHandler);`,
          },
        },
        {
          id: 'aapi-pipeline-2',
          kind: 'mcq',
          bridge: 'You mentioned the limiter comes after CORS. Why not put the limiter first?',
          interviewer: 'Why is the rate limiter registered after cors() and not at the very top?',
          options: [
            {
              text: 'cors() answers preflight OPTIONS requests itself with a 204 and ends the response, so preflights never reach the limiter and never spend the 300-request budget',
              why: 'Correct. The cors package ends preflights by default (preflightContinue is false, success status 204), so anything registered after it never sees them.',
            },
            {
              text: 'The limiter needs req.cookies, which only exists after cors() runs',
              why: 'cookie-parser populates req.cookies, not cors, and the limiter keys on req.ip rather than cookies.',
            },
            {
              text: 'Express forbids a Redis-backed middleware before CORS headers are set',
              why: 'No such rule exists. Any middleware can run before cors(); the ordering is a design choice with a trade-off.',
            },
            {
              text: 'cors() must run last so it can read the rate-limit headers',
              why: 'cors() sets request-side decisions and its own headers; it does not need to run after the limiter, and it is not last here anyway.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-pipeline-3',
          kind: 'oneword',
          bridge: 'Right. Let us talk about the end of the chain. How does Express recognise your error handler?',
          interviewer:
            'Express decides that a function is an error-handling middleware by counting something about its signature. How many arguments must it declare?',
          accepted: ['4', 'four', 'four arguments', '4 arguments'],
          explanation:
            'Error handlers have the signature (err, req, res, next). The Express docs describe error-handling functions as having four arguments instead of three, which is why the unused _next in errorHandler must stay in the signature.',
        },
        {
          id: 'aapi-pipeline-4',
          kind: 'open',
          bridge: 'Okay, so you know your own bug. Prove it to me.',
          interviewer:
            'You say invalid JSON comes back without CORS headers. Trace that request through the chain, and tell me how you would prove it and fix it.',
          modelAnswer:
            "express.json runs before cors. When the body is malformed it throws a SyntaxError, Express skips every normal middleware and jumps to the error handler, which returns a 400. The request never reached cors(), so the response has no Access-Control-Allow-Origin, and a browser reports an opaque network error instead of a readable 400.\n\nI'd write the failing test first: a supertest request with an allowed Origin header and a broken JSON body, asserting the 400 carries the allow-origin header. It fails today. Then I move cors() above express.json, since it only needs headers, not the body. The 413 for oversize bodies has the same problem and the same fix.",
          keyPoints: [
            'next(err) skips all non-error middleware to the first four-argument handler',
            'cors() never ran, so no ACAO header on the parse-failure response',
            'Failing test first, then move cors above express.json',
            'Same defect covers the 413 path',
          ],
          code: {
            lang: 'typescript',
            caption: 'Failing test first (supertest, vitest). Not in the repo today; written to match the e2e style.',
            source: `it("keeps CORS headers on a malformed JSON 400", async () => {
  const res = await request(buildApp())
    .post("/api/auth/login")
    .set("Origin", "http://localhost:5173")
    .set("Content-Type", "application/json")
    .send('{"email": ');

  expect(res.status).toBe(400);
  expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
});`,
          },
        },
      ],
      takeaway:
        'In Express the order is the behaviour. Say the order, give one reason per slot, and name the one slot you would move.',
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'aapi-split',
      title: 'buildApp() versus index.ts',
      level: 'warmup',
      setup: 'The interviewer notices two entry files and asks why.',
      steps: [
        {
          id: 'aapi-split-1',
          kind: 'open',
          interviewer: 'Why did you split app.ts from index.ts?',
          modelAnswer:
            "app.ts exports buildApp(), which only assembles middleware and routes and returns an Express instance. index.ts owns process concerns: the production-config check, probing Postgres, listen, and the signal handlers. The reason is testability. The e2e suite runs supertest against buildApp(), so tests hit the real middleware chain and real routes against Testcontainers Postgres and Redis without binding a port, installing SIGTERM handlers or calling process.exit.\n\nIf pushed: it's also a general rule, a module that builds and starts the app can't be imported twice. One leftover: index.ts still does export default app, which tests don't use, and importing it would start a server.",
          keyPoints: [
            'buildApp(): no listen(), no signal handlers, no process.exit',
            'index.ts: config check, DB probe, listen, graceful shutdown',
            'Tests use the real chain through supertest without a port',
            'Admits the unused export default app',
          ],
        },
        {
          id: 'aapi-split-2',
          kind: 'mcq',
          bridge: 'Good. Now the boot order inside index.ts.',
          interviewer: 'Which order does startServer() follow, and why?',
          options: [
            {
              text: 'Production-config check, then Postgres SELECT 1, then listen',
              why: 'Correct. The task never reports itself listening if it cannot reach its database, so ECS and the ALB see a task that never became healthy rather than one that is up and returning 500s.',
            },
            {
              text: 'listen first, then probe Postgres in the background',
              why: 'That would accept traffic before the dependency is verified, the opposite of the intent.',
            },
            {
              text: 'Probe Redis, then Postgres, then listen',
              why: 'Redis is deliberately not a startup gate; its client logs errors and keeps retrying.',
            },
            {
              text: 'Run migrations, then listen',
              why: 'Migrations are a separate deploy step (db:deploy), not run at container start, which avoids several tasks racing to migrate.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-split-3',
          kind: 'code-fill',
          bridge: 'Let us make it concrete: how does a test use the split?',
          interviewer: 'Fill in the blank so the test exercises the real middleware chain without opening a port.',
          lang: 'typescript',
          template: `import request from "supertest";
import { buildApp } from "../../src/app";

it("answers 404 JSON for an unknown route", async () => {
  const res = await request(___).get("/api/nope");
  expect(res.status).toBe(404);
});`,
          blanks: [['buildApp()', 'buildApp( )']],
          explanation:
            'supertest accepts an Express app (a request listener) and binds it to an ephemeral port itself. Passing buildApp() instead of importing index.ts avoids the real listen() and the signal handlers.',
        },
        {
          id: 'aapi-split-4',
          kind: 'open',
          bridge: 'And if the database is down when the task boots?',
          interviewer: 'What does the process do if Postgres is unreachable at boot, and what about Redis?',
          modelAnswer:
            "Postgres: index.ts runs SELECT 1 before listen, logs the error and exits with code 1. ECS sees a task that never became healthy and retries, which is better than a task that is up but 500s everything.\n\nRedis is not a startup gate. The ioredis client has an error listener that logs and doesn't crash, and maxRetriesPerRequest is 3 so commands fail fast. But Redis is a hard dependency at request time, because the global rate limiter and sessions both use it. So a Redis outage after boot hurts a lot even though boot doesn't check it. I'd call that out as a weak spot, not a feature.",
          keyPoints: [
            'Postgres probe before listen, exit 1 on failure',
            'Redis client logs errors rather than crashing',
            'Honest about Redis being a runtime hard dependency',
          ],
        },
      ],
      takeaway: 'Build the app in one module and run it in another; boot should fail fast on dependencies you cannot live without.',
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'aapi-proxy',
      title: 'trust proxy and the client IP',
      level: 'core',
      setup: 'The app sits behind an ALB and keys rate limits by req.ip.',
      steps: [
        {
          id: 'aapi-proxy-1',
          kind: 'open',
          interviewer: 'Why trust proxy set to 1 and not true?',
          modelAnswer:
            "Behind a load balancer the TCP peer is the ALB, so without this setting req.ip would be the ALB's private address and every user would share one rate-limit bucket. trust proxy tells Express to derive req.ip from X-Forwarded-For. A number n means trust n hops: the socket address is the first hop, and Express then reads X-Forwarded-For from right to left to the first untrusted address. With true, Express takes the left-most entry, and a client can forge that by sending its own X-Forwarded-For. One means I trust exactly the one proxy I control and take the address it appended.\n\nIf pushed: that number is tied to topology. Add a second proxy, like CloudFront, and it has to become 2.",
          keyPoints: [
            'Unset: req.ip is the ALB, one shared bucket for everyone',
            'true: left-most XFF entry, spoofable unless the proxy overwrites the header',
            'n: counts hops from the socket, reads XFF right to left',
            'Setting depends on topology',
          ],
        },
        {
          id: 'aapi-proxy-2',
          kind: 'mcq',
          bridge: 'Let us check that with a concrete header.',
          interviewer:
            'The socket peer is the ALB. A client sent X-Forwarded-For: 9.9.9.9 and the ALB appended the real client, so Express sees "X-Forwarded-For: 9.9.9.9, 1.2.3.4". With trust proxy = 1, what is req.ip?',
          options: [
            { text: '1.2.3.4', why: 'Correct. The socket (the ALB) is the one trusted hop; reading right to left, the first untrusted address is 1.2.3.4, the one the ALB appended.' },
            { text: '9.9.9.9', why: 'That is the client-supplied, forgeable entry. With trust proxy = true Express would take the left-most value, which is exactly why true is dangerous.' },
            { text: 'The ALB private IP', why: 'That is what you would get with trust proxy unset, not with 1.' },
            { text: 'undefined, because there are two entries', why: 'Express handles multi-entry X-Forwarded-For normally; nothing becomes undefined.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-proxy-3',
          kind: 'code-bug',
          bridge: 'A teammate proposes this to be safe about proxies. Review it.',
          interviewer: 'Find the line that lets a client choose its own rate-limit identity.',
          code: {
            lang: 'typescript',
            caption: 'Review exercise. The AstriX repo uses a hop count of 1.',
            source: `const app = express();
// Browser -> ALB -> Express
app.set("trust proxy", true);
app.use(apiLimiter);`,
          },
          bugLines: [3],
          explanation:
            'trust proxy = true makes req.ip the left-most X-Forwarded-For entry. Unless the last trusted proxy overwrites the header, a client can send its own and rotate fake IPs to dodge the limiter. The Express behind-proxies guide warns about exactly this. Use the hop count (1) or the proxy subnet.',
          fixedSource: `const app = express();
// Browser -> ALB -> Express
app.set("trust proxy", 1);
app.use(apiLimiter);`,
        },
        {
          id: 'aapi-proxy-4',
          kind: 'open',
          bridge: 'Your code comment says something different from your infrastructure.',
          interviewer: 'The comment says CloudFront then ALB. Is that right, and what would break if it were?',
          modelAnswer:
            "No, and I caught that while re-reading: the comment says CloudFront then ALB, but the Terraform says the distribution is frontend-only and the API isn't routed through it. So the real chain is browser to ALB to Express, and a value of 1 is still correct, just for a different reason than the comment gives. I'd fix the comment.\n\nIf CloudFront ever did front the API, the value would need to be 2. Otherwise req.ip would be a CloudFront edge address and the limiter would throttle unrelated users together. I'd add a test that sends X-Forwarded-For with two entries and asserts req.ip, so a refactor can't change it silently.",
          keyPoints: [
            'Stale comment: infra/modules/cloudfront_s3 says the API is not routed through the distribution',
            '1 is still right for a single ALB hop',
            'Would need to be 2 behind CloudFront plus ALB',
            'A test that pins req.ip behaviour',
          ],
        },
      ],
      takeaway: 'trust proxy is a hop count tied to your topology; true is for when the edge proxy overwrites the header.',
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'aapi-async',
      title: 'asyncHandler and Express 4 vs 5',
      level: 'core',
      setup: 'Every controller is wrapped in asyncHandler. The interviewer wants the mechanism and the upgrade story.',
      steps: [
        {
          id: 'aapi-async-1',
          kind: 'open',
          interviewer: 'Why do you have an asyncHandler, and could you drop it?',
          modelAnswer:
            "Express 4 doesn't await handlers. If an async controller throws, the returned promise rejects with nobody listening. Node 15 and later treats an unhandled rejection as fatal by default, and before that the request would just hang. asyncHandler wraps the controller in try/catch and forwards to next(error), so the central error handler runs. It also catches things that look synchronous, like schema.parse or roleGuard, because inside an async function they become rejections.\n\nIn Express 5 a handler that returns a rejected promise is forwarded to next automatically, so I could delete it after the upgrade. I avoided the express-async-errors monkey patch because it modifies Express internals.",
          keyPoints: [
            'Express 4: rejected promise from a handler is ignored by the framework',
            'Node 15+: unhandled rejection crashes the process by default',
            'Wrapper converts rejection to next(err)',
            'Express 5 does this natively, so the wrapper becomes deletable',
          ],
          code: {
            lang: 'typescript',
            caption: 'backend/src/middlewares/asyncHandler.middleware.ts, abridged.',
            source: `export const asyncHandler =
  (controller: AsyncControllerType): AsyncControllerType =>
  async (req, res, next) => {
    try {
      await controller(req, res, next);
    } catch (error) {
      next(error);
    }
  };`,
          },
        },
        {
          id: 'aapi-async-2',
          kind: 'code-bug',
          bridge: 'Here is a version a teammate wrote in a hurry.',
          interviewer: 'It looks fine and passes the happy-path test. Which line breaks error handling?',
          code: {
            lang: 'typescript',
            caption: 'Review exercise. Same wrapper with one line changed.',
            source: `export const asyncHandler =
  (controller: AsyncControllerType): AsyncControllerType =>
  async (req, res, next) => {
    try {
      controller(req, res, next);
    } catch (error) {
      next(error);
    }
  };`,
          },
          bugLines: [5],
          explanation:
            'Without await, the try/catch only sees synchronous throws from starting the promise. The rejection happens later, outside the try, so it becomes an unhandled rejection (process crash) and the request hangs. Awaiting is what turns the rejection into a catchable exception.',
          fixedSource: `export const asyncHandler =
  (controller: AsyncControllerType): AsyncControllerType =>
  async (req, res, next) => {
    try {
      await controller(req, res, next);
    } catch (error) {
      next(error);
    }
  };`,
        },
        {
          id: 'aapi-async-3',
          kind: 'mcq',
          bridge: 'Say you do the upgrade tomorrow.',
          interviewer:
            'Besides deleting asyncHandler, which Express 4 to 5 change is most likely to bite code that reads the body?',
          options: [
            {
              text: 'req.body is undefined, not {}, when no body parser has run for the request',
              why: 'Correct, per the Express 5 migration guide. In Express 4 it defaulted to {}. Here a request with the wrong Content-Type would reach Zod as undefined rather than {} and still fail validation, but any code doing req.body.field without a check would throw.',
            },
            { text: 'express.json no longer enforces a size limit', why: 'The limit option still applies, and the default stays 100kb.' },
            { text: 'Async handlers must now call next() manually', why: 'The reverse: Express 5 forwards rejected promises for you.' },
            { text: 'cors() stops working with credentials', why: 'cors is a separate package, unaffected by the Express major version.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-async-4',
          kind: 'open',
          bridge: 'And what still kills the process even with the wrapper?',
          interviewer: 'Can an error still escape asyncHandler? What does your process do when one does?',
          modelAnswer:
            "Yes, anything that isn't awaited inside the controller: a fire-and-forget promise or a callback. Those become unhandled rejections or uncaught exceptions. Node's default mode for unhandled rejections is to throw, so the process dies and ECS restarts it. I have no process-level handler registered, so the only evidence is the default stack print rather than a structured pino line.\n\nSo my rule is always await, and I'd add handlers for unhandledRejection and uncaughtException that log through pino and then exit. I wouldn't try to keep running after them, since the state is unknown.",
          keyPoints: [
            'Un-awaited promises escape the wrapper',
            'Default: unhandled rejection raises an uncaught exception, process exits',
            'No handler registered today, so no structured log',
            'Log then exit, do not continue',
          ],
        },
      ],
      takeaway: 'Express 4 ignores the promise your handler returns; Express 5 reads it. The wrapper is a bridge, not a pattern to keep.',
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'aapi-errors',
      title: 'Debug: the terminal error handler',
      level: 'deep',
      setup:
        'You are reading errorHandles.middleware.ts. It works, but a review comment says one branch could hide a server fault.',
      steps: [
        {
          id: 'aapi-errors-1',
          kind: 'code-bug',
          interviewer: 'Which line makes a server-side bug look like a client error?',
          code: {
            lang: 'typescript',
            caption: 'Abridged from backend/src/middlewares/errorHandles.middleware.ts:25-73.',
            source: `export const errorHandler: ErrorRequestHandler = (error, req, res, _next): any => {
  (req.log ?? logger).error({ err: error, path: req.path }, "Request failed");

  if (error instanceof SyntaxError) {
    return res.status(400).json({ message: "Invalid JSON format." });
  }
  if (error?.type === "entity.too.large" || error?.status === 413) {
    return res.status(413).json({ message: "Request body is too large." });
  }
  if (error instanceof ZodError) return formatZodError(res, error);
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({ message: error.message, errorCode: error.errorCode });
  }
  return res.status(500).json({ message: "Internal Server Error" });
};`,
          },
          bugLines: [4],
          explanation:
            'Any SyntaxError anywhere maps to a 400. body-parser sets error.type to "entity.parse.failed" for bad JSON, but a JSON.parse of a corrupt Redis cache value is also a SyntaxError and would be reported as the client\'s fault, so 5xx alerts would never fire. Narrow it to error.type === "entity.parse.failed".',
          fixedSource: `export const errorHandler: ErrorRequestHandler = (error, req, res, _next): any => {
  (req.log ?? logger).error({ err: error, path: req.path }, "Request failed");

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON format." });
  }
  if (error?.type === "entity.too.large" || error?.status === 413) {
    return res.status(413).json({ message: "Request body is too large." });
  }
  if (error instanceof ZodError) return formatZodError(res, error);
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({ message: error.message, errorCode: error.errorCode });
  }
  return res.status(500).json({ message: "Internal Server Error" });
};`,
        },
        {
          id: 'aapi-errors-2',
          kind: 'open',
          bridge: 'Fine. Could that cause a real incident?',
          interviewer: 'Explain the failure mode, and how you would prove it before fixing it.',
          modelAnswer:
            "The risk is masking. Say a service does JSON.parse on a cached value, the cache is corrupted, and it throws a SyntaxError. The handler returns 400 to the user, logs it as a generic error, and any alert on 5xx never fires, because nothing returned a 5xx. It's a real server fault dressed as a client mistake.\n\nI'd reproduce it with a test: stub a service to throw new SyntaxError, call the route, and assert 500. It fails today. Then I narrow the branch to body-parser's own error type, entity.parse.failed, and keep the test so the branch can't widen again.",
          keyPoints: [
            'Masking: wrong status, wrong alert behaviour',
            'Reproduce with a stubbed service throwing SyntaxError',
            'Fix by matching error.type from body-parser',
            'Keep the test as a regression guard',
          ],
        },
        {
          id: 'aapi-errors-3',
          kind: 'mcq',
          bridge: 'Let us talk about what Express does if you had no handler at all.',
          interviewer:
            'Your custom handler has already started streaming a response when an error occurs. What does the Express guide tell you a custom handler should do?',
          options: [
            { text: 'If res.headersSent, call next(err) so the default handler closes the connection', why: 'Correct, per the Express error-handling guide: once headers are sent you cannot write a new status, so you delegate to the default handler, which closes the connection.' },
            { text: 'Call res.status(500).json() anyway', why: 'That throws ERR_HTTP_HEADERS_SENT because headers cannot be changed after they are sent.' },
            { text: 'Swallow the error silently', why: 'The client would hang on a half-written response and you would lose the failure.' },
            { text: 'Call process.exit(1)', why: 'Overreaction; a single failed response is not a reason to kill the process.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-errors-4',
          kind: 'code-fill',
          bridge: 'Which brings up a missing branch in your handler.',
          interviewer: 'Complete the guard that AstriX\'s handler does not have today.',
          lang: 'typescript',
          template: `export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.___) {
    return next(error);
  }
  return res.status(500).json({ message: "Internal Server Error" });
};`,
          blanks: [['headersSent']],
          explanation:
            'res.headersSent is true once the status line and headers went out. The Express guide says a custom handler must delegate to the built-in one at that point, which then closes the connection. Note this also means the fourth parameter must be named and used, not just present for arity.',
        },
        {
          id: 'aapi-errors-5',
          kind: 'open',
          bridge: 'Last point on this handler: it logs at error level for everything.',
          interviewer: 'Is logging every failure at error level a problem?',
          modelAnswer:
            "Yes, for alerting. The handler logs first and always at error level, including Zod failures and 404s from services. An alert on error count would fire on user typos. I'd log by class: 4xx at warn or info, and only 5xx at error, so the error stream means something. The handler already branches by type, so it's a small change: pick the level in each branch.\n\nA related thing I'd tell the interviewer: pino-http logs its own completion line at info regardless of status, with an err object attached for 5xx. So a failing request already produces two lines sharing the same request ID, and I'd keep both but make the levels honest.",
          keyPoints: [
            '4xx are expected; alerting should key on 5xx',
            'Choose level per branch of the handler',
            'Two lines per failing request share req.id',
            'pino-http default level is info even for 5xx (verified in pino-http logger.js)',
          ],
        },
      ],
      takeaway: 'An error handler is a classification function: be exact about which errors are the client\'s and which are yours.',
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'aapi-zod',
      title: 'Validation at the boundary with Zod',
      level: 'core',
      setup: 'Every controller starts with schema.parse(...). The interviewer asks why there and not in middleware.',
      steps: [
        {
          id: 'aapi-zod-1',
          kind: 'open',
          interviewer: 'How does validation work at your API boundary, and why Zod in the controller rather than as middleware?',
          modelAnswer:
            "Every input is parsed with a Zod 4 schema inside the controller: body, path params and query. Ids are uuid strings so garbage is a 400 before Postgres would raise an invalid-uuid error and surface a 500. Schemas also normalise: email is trimmed and lower-cased, pageSize is coerced to a number and capped at 100. A ZodError bubbles through asyncHandler to the central handler, which returns 400 with a field and message list.\n\nI parse in the controller because each handler needs a mix of params, query and body and uses the typed result immediately. A generic middleware would have to stash parsed data on req and lose types. The cost is repetition, and the next refactor would be a validate helper returning typed data.",
          keyPoints: [
            'Parse body, params and query in the controller with Zod 4',
            'uuid ids stop invalid input before it becomes a Postgres 500',
            'Normalisation: trim, toLowerCase, coerce, defaults',
            'Repetition is the cost; a typed validate helper is the next step',
          ],
        },
        {
          id: 'aapi-zod-2',
          kind: 'mcq',
          bridge: 'A reviewer worries about mass assignment.',
          interviewer:
            'A client posts { "name": "Acme", "role": "OWNER" } to an endpoint whose schema is z.object({ name: z.string() }). What reaches your service?',
          options: [
            { text: '{ name: "Acme" } only, because z.object strips unknown keys by default', why: 'Correct, per the Zod docs: unrecognised keys are stripped from the parsed result. That is built-in mass-assignment protection as long as the service uses the parsed output, not req.body.' },
            { text: 'Both keys, because Zod only validates', why: 'Zod returns a new parsed value; with the default object behaviour unknown keys are dropped from it.' },
            { text: 'A 400, because extra keys are an error by default', why: 'That is z.strictObject (or .strict()), which is opt-in.' },
            { text: '{ name: "Acme", role: "OWNER" } only in non-production', why: 'Zod\'s behaviour does not depend on NODE_ENV.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-zod-3',
          kind: 'code-fill',
          bridge: 'Query strings are always strings, though.',
          interviewer: 'Complete the pagination schema so ?pageSize=20 becomes the number 20 and is capped.',
          lang: 'typescript',
          template: `export const paginationQuerySchema = z.object({
  pageSize: z.___.number().int().min(1).max(100).optional().default(10),
  pageNumber: z.coerce.number().int().min(1).optional().default(1),
});`,
          blanks: [['coerce']],
          explanation:
            'z.coerce.number() runs Number(input) first. max(100) bounds response size and serialization time on the event loop. The repo duplicates this block in project.validation.ts and task.validation.ts, and pageNumber has no upper bound, so a huge OFFSET is possible.',
        },
        {
          id: 'aapi-zod-4',
          kind: 'open',
          bridge: 'You said repetition is the cost. Show me what you would write.',
          interviewer: 'Sketch the validate helper you would introduce, and what you would watch for.',
          modelAnswer:
            "A small function that takes a schema bundle and returns typed data, so controllers keep their typing and lose the boilerplate. Something like validate({ body, params, query }, req) that calls parse on each present schema and returns an object. I'd keep it a function, not middleware, for the typing reason I gave.\n\nThings to watch: Express 5 makes req.query a getter, so a middleware that writes parsed values back to req.query would break on upgrade. The function approach avoids that. And I'd keep strict errors flowing as ZodError so the central handler formats them in one place.",
          keyPoints: [
            'Function returning typed data, not middleware that mutates req',
            'Express 5: req.query is a getter, so writing back breaks',
            'Keep throwing ZodError for one formatter',
          ],
          code: {
            lang: 'typescript',
            caption: 'Sketch, not in the repo. Types are derived from the schemas so the controller keeps full inference.',
            source: `import { z, ZodType } from "zod";
import type { Request } from "express";

type Schemas = { body?: ZodType; params?: ZodType; query?: ZodType };
type Out<S extends Schemas> = {
  [K in keyof S]: S[K] extends ZodType ? z.infer<S[K]> : never;
};

export const validate = <S extends Schemas>(schemas: S, req: Request): Out<S> => {
  const out: Record<string, unknown> = {};
  if (schemas.body) out.body = schemas.body.parse(req.body);
  if (schemas.params) out.params = schemas.params.parse(req.params);
  if (schemas.query) out.query = schemas.query.parse(req.query);
  return out as Out<S>;
};`,
          },
        },
      ],
      takeaway: 'Parse at the edge, return typed values, and let one handler format the failures.',
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'aapi-login-schema',
      title: 'Debug: the login schema reuses the password policy',
      level: 'core',
      setup: 'A tester reports that logging in with a short password returns 400 instead of 401.',
      steps: [
        {
          id: 'aapi-login-schema-1',
          kind: 'code-bug',
          interviewer: 'Find the line that causes it.',
          code: {
            lang: 'typescript',
            caption: 'Abridged from backend/src/validation/auth.validation.ts:3-39.',
            source: `const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});`,
          },
          bugLines: [9],
          explanation:
            'Login reuses the full strength policy. A weak password returns a 400 before any credential check, which reveals the policy to anyone probing, and if the policy is ever tightened, existing users with older passwords are rejected by the validator until they reset. Login should only check that a password was supplied.',
          fixedSource: `const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});`,
        },
        {
          id: 'aapi-login-schema-2',
          kind: 'open',
          bridge: 'Describe the consequences, not just the line.',
          interviewer: 'Why does this matter? Give me the consequences.',
          modelAnswer:
            "Three consequences. One, a weak password gets a 400 validation error instead of a 401 credential failure, so the response tells a prober your password rules. Two, if we ever tighten the policy, users whose existing passwords predate it are locked out at the validator with a 400 until they go through reset. Three, the client gets two different failure shapes from one form, a 400 validation list and a 401, so the front end has to special-case both. Note the rate limiter counts either, since anything of 400 or above counts as a failure.\n\nStrength rules belong on register, reset and change-password only. Login should accept whatever was stored and let the credential check decide.",
          keyPoints: [
            '400 instead of 401 leaks the policy',
            'Policy tightening locks out legacy passwords',
            'Strength rules only where a password is being set',
          ],
        },
        {
          id: 'aapi-login-schema-3',
          kind: 'mcq',
          bridge: 'The fix I chose added a maximum length. Defend it.',
          interviewer: 'Why put a maximum length on the password in the login schema?',
          options: [
            { text: 'Most bcrypt implementations only use the first 72 bytes, and an unbounded string is also a needless CPU and memory input', why: 'Correct. OWASP\'s password storage guidance says bcrypt\'s limit is 72 bytes for most implementations. The 1 MB body limit is the only cap otherwise.' },
            { text: 'Because Postgres cannot store longer passwords', why: 'Only a hash is stored, and its length is fixed.' },
            { text: 'Because Zod refuses strings over 128 characters by default', why: 'Zod has no default string maximum.' },
            { text: 'To make login faster than register', why: 'Length caps are about bounding input, not speed.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-login-schema-4',
          kind: 'open',
          bridge: 'You are changing behaviour that clients may rely on.',
          interviewer: 'How would you ship this fix safely?',
          modelAnswer:
            "Test first. I'd add an e2e test that logs in a registered user with a wrong but weak password and expects 401, which fails today with a 400. Then change the schema. It's a behaviour change visible to the client, so I'd check what the front end does with a login 400, since the client reads error shapes. The contract e2e test pins response shapes the client relies on, so I'd run that too.\n\nThis one is low risk, because relaxing a validator on login only changes which error a bad credential gets. I'd mention it in the PR description so the front-end owner isn't surprised.",
          keyPoints: [
            'Failing e2e test first',
            'Check how the client treats login 400 vs 401',
            'Contract test as safety net',
          ],
        },
      ],
      takeaway: 'Validate strength where you set a secret, and only presence where you check one.',
    },

    // ---------------------------------------------------------------- 8
    {
      id: 'aapi-cors',
      title: 'Helmet, CORS and credentials',
      level: 'core',
      setup: 'The SPA calls the API with a bearer token and a refresh cookie, from a different origin.',
      steps: [
        {
          id: 'aapi-cors-1',
          kind: 'open',
          interviewer: 'Explain your helmet, CORS and body-limit configuration and the reasoning.',
          modelAnswer:
            "Helmet is called with defaults. For a JSON API the useful ones are nosniff, HSTS and removing X-Powered-By; CSP and frame options are mostly inert. CORS uses an explicit allow-list built from FRONTEND_ORIGIN, a comma-separated env var. credentials is true because the refresh token is a cookie, and that's exactly why a wildcard origin can't be used: browsers block a credentialed response whose Access-Control-Allow-Origin is star.\n\nThe body limit is express.json with limit 1mb, explicit instead of the implicit 100kb default, and I don't mount urlencoded because no route reads form bodies. What I'd flag: no maxAge on CORS, x-request-id isn't in allowed or exposed headers, and there's no compression.",
          keyPoints: [
            'Helmet defaults; which headers matter for JSON',
            'Allow-list, not star, because of credentials',
            'Explicit body limit; no urlencoded parser',
            'Self-identified gaps: maxAge, exposedHeaders, compression',
          ],
        },
        {
          id: 'aapi-cors-2',
          kind: 'mcq',
          bridge: 'A common misconception: let me test it.',
          interviewer: 'Is CORS a security control for your API?',
          options: [
            { text: 'No. It is a browser policy about which pages can read responses; curl and servers ignore it', why: 'Correct. It does not stop anyone calling the API directly, and it does not by itself stop CSRF on simple requests.' },
            { text: 'Yes, it blocks requests from unknown origins before they reach the server', why: 'The server still processes the request; the browser just refuses to expose the response (and preflights stop non-simple requests before they are sent).' },
            { text: 'Yes, it replaces authentication for browser clients', why: 'CORS never authenticates anyone.' },
            { text: 'Only when credentials is false', why: 'Credentials change which responses the browser may share, not whether CORS is a server-side control.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-cors-3',
          kind: 'code-bug',
          bridge: 'Show me the ordering problem in code.',
          interviewer: 'Which line makes the browser see an opaque error on a malformed-JSON request?',
          code: {
            lang: 'typescript',
            caption: 'Condensed order from app.ts:95-127.',
            source: `app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);`,
          },
          bugLines: [2],
          explanation:
            'express.json runs before cors, so a parse failure or 413 jumps to the error handler without ever passing cors(), and the response lacks CORS headers. cors() only needs request headers, so it can sit above the body parser. cookie-parser can stay below it.',
          fixedSource: `app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());`,
        },
        {
          id: 'aapi-cors-4',
          kind: 'code-fill',
          bridge: 'Another browser-side gap: the request ID.',
          interviewer: 'Complete the option that lets browser JavaScript read the x-request-id response header.',
          lang: 'typescript',
          template: `app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    ___: ["x-request-id"],
  })
);`,
          blanks: [['exposedHeaders']],
          explanation:
            'exposedHeaders sets Access-Control-Expose-Headers, the allowlist of response headers that page JavaScript may read; without it only CORS-safelisted headers are visible. To let the browser also send its own ID you would add it to allowedHeaders, which triggers a preflight.',
        },
        {
          id: 'aapi-cors-5',
          kind: 'open',
          bridge: 'Last scenario for this topic.',
          interviewer: 'A teammate wants app.use(cors()) with no options to "fix CORS errors". What do you say?',
          modelAnswer:
            "No. Default cors() answers with a wildcard origin and no credentials, so the refresh cookie wouldn't be sent and the fix wouldn't even work for our cookie flow. The next thing people reach for is reflecting any origin with credentials true, and that lets any website make credentialed requests as the user and read the answers. That's a real vulnerability.\n\nI'd diagnose first. Is the frontend origin missing from the env var? It has to be the full origin, with scheme and port, no trailing slash, since the Origin header never has one. Is a preflight failing because a header isn't in allowedHeaders? Or is the error response coming from a layer before CORS, like the malformed-JSON case? DevTools tells me which. Then fix the config or the ordering, not widen it. For wildcard subdomains I'd parse the URL and compare a suffix with a leading dot, never a substring check.",
          keyPoints: [
            'Wildcard plus credentials is blocked by browsers; reflecting origins is a vulnerability',
            'Diagnose: env value, preflight headers, or an error from before cors',
            'No trailing slash; Origin never has one',
            'Strict parsed-URL checks for subdomain patterns',
          ],
        },
      ],
      takeaway: 'CORS is a browser read policy. Keep the allow-list explicit and make sure every response, errors included, passes through it.',
    },

    // ---------------------------------------------------------------- 9
    {
      id: 'aapi-ratelimit',
      title: 'Rate limiting design',
      level: 'core',
      setup: 'AstriX has a global limiter plus per-route limiters on auth endpoints, all Redis-backed.',
      steps: [
        {
          id: 'aapi-ratelimit-1',
          kind: 'open',
          interviewer: 'Explain your rate-limiting design.',
          modelAnswer:
            "Two layers. A global limiter, 300 requests per 15 minutes per IP, after CORS and skipping /health. Then route limiters: login and register share a bucket of 5 that counts only failures through skipSuccessfulRequests, refresh 30, password reset 5, OAuth 20, email verification 5, change password 10, delete account 5. All use express-rate-limit with rate-limit-redis, so counters are shared across ECS tasks and survive restarts. An in-memory store would multiply the limit by the task count and reset on every deploy.\n\nThe algorithm is a fixed window, so it allows a 2x burst across a boundary. And it's IP-only: no per-account lockout, and shared NAT users share a bucket. I'd add a per-email counter for login.",
          keyPoints: [
            'Global plus per-route limiters, all Redis-backed',
            'Why Redis: shared across tasks, survives restarts',
            'skipSuccessfulRequests: only failures count for login',
            'Fixed window and IP-only are the stated weaknesses',
          ],
        },
        {
          id: 'aapi-ratelimit-2',
          kind: 'mcq',
          bridge: 'Let us do arithmetic on that fixed window.',
          interviewer:
            'The global limit is 300 per 15-minute fixed window. A client sends 300 requests in the last second of one window and 300 in the first second of the next. How many requests were accepted in about two seconds?',
          options: [
            { text: '600, because the counter resets at the window boundary', why: 'Correct. Each window sees 300, within its limit. This 2x edge burst is the known weakness of fixed windows; sliding window or token bucket avoid it.' },
            { text: '300, because the limiter remembers the previous window', why: 'A fixed window does not look back; that would be a sliding window.' },
            { text: '150, because limits are split across two windows', why: 'There is no such splitting.' },
            { text: '0, because the second burst is rejected as abuse', why: 'Nothing in a fixed counter detects bursts across a reset.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-ratelimit-3',
          kind: 'oneword',
          bridge: 'On the login limiter, specifically.',
          interviewer:
            'Which express-rate-limit option makes the login limiter count only failed attempts? Give the option name.',
          accepted: ['skipSuccessfulRequests', 'skip successful requests'],
          explanation:
            'skipSuccessfulRequests: true. By default a response with status below 400 counts as successful (requestWasSuccessful), so only 4xx and 5xx burn the budget. The consequence: login and register share one bucket, and an attacker with valid credentials is not throttled.',
        },
        {
          id: 'aapi-ratelimit-4',
          kind: 'open',
          bridge: 'Why do both limiters appear in your load-test notes?',
          interviewer: 'Two limiters stack on login. How did that show up in practice, and what does it tell you about the design?',
          modelAnswer:
            "Both must pass: the global limiter counts every request, and the auth limiter counts failures. When I provisioned load-test users, a brand-new user's first login always fails with a 401 before registration, and that failure counts against the budget of 5. So every new user costs one counted failure, and I had to raise both env limits for the k6 run, API_RATE_LIMIT_MAX and AUTH_RATE_LIMIT_MAX. And since k6 runs from one machine, the IP-keyed limiters see a single client no matter how many users I simulate.\n\nWhat it tells me: the limits are configurable for a reason, and the limiters are not exercised under load runs, so a separate test has to cover them. The repo has a script that asserts 200, 200, 200, 429, 429 against real Redis.",
          keyPoints: [
            'Failed first login counts; N new users cost N failures',
            'Raise both limits for load tests; one k6 machine is one IP',
            'Limiters need their own test; load runs bypass them by design',
          ],
        },
      ],
      takeaway: 'Rate limiting is a stack of independent counters; know each counter\'s key, window and what it counts.',
    },

    // ---------------------------------------------------------------- 10
    {
      id: 'aapi-ratelimit-fail',
      title: 'When the limiter\'s store fails',
      level: 'deep',
      setup: 'Redis is down. The global limiter is the first thing after CORS.',
      steps: [
        {
          id: 'aapi-ratelimit-fail-1',
          kind: 'open',
          interviewer: 'What happens to a normal API request when Redis is unreachable, and is that the right behaviour?',
          modelAnswer:
            "express-rate-limit has passOnStoreError, default false, so it fails closed. The store call throws, the error goes to my error handler, and the request returns a 500. Because the limiter is global, that takes down every API route except /health and /metrics, even routes that never needed Redis for anything else.\n\nI'd say for the global limiter that's wrong: it turns a cache outage into a total outage. Fail open there, set passOnStoreError true, and accept that limiting is off while Redis is down. For auth endpoints I'd keep it closed, since losing brute-force protection exactly when things are degraded is worse.",
          keyPoints: [
            'Default passOnStoreError is false, so fail closed',
            'Global limiter makes Redis a hard dependency for every route',
            'Different failure mode per limiter: open for global, closed for auth',
          ],
        },
        {
          id: 'aapi-ratelimit-fail-2',
          kind: 'code-fill',
          bridge: 'Show me the change.',
          interviewer: 'Complete the option so the global limiter lets traffic through when the store throws.',
          lang: 'typescript',
          template: `const apiLimiter = createRateLimiter("api", {
  max: config.API_RATE_LIMIT_MAX,
  skip: (req) => req.path === "/health",
  passOnStoreError: ___,
});`,
          blanks: [['true']],
          explanation:
            'passOnStoreError: true fails open: the request proceeds unlimited and the error is logged. The docs describe the default (false) as failing closed by passing the error to the Express error handler. Note createRateLimiter spreads options before store, so this option flows through.',
        },
        {
          id: 'aapi-ratelimit-fail-3',
          kind: 'open',
          bridge: 'How would you know you got it right?',
          interviewer: 'How would you test the fail-open change without a real outage?',
          modelAnswer:
            "An integration test with a stub store whose increment method throws. I'd build a tiny Express app with the limiter configured with passOnStoreError true and assert a 200 from a plain route. For the auth limiter, the same stub with the default setting, asserting that the request does not succeed. That locks in the split behaviour.\n\nThen, in staging, a chaos check: stop Redis for sixty seconds and watch the error rate, ALB targets and ECS task replacement. I haven't run that, so today it's a reasoned risk from the code and config, not an observed incident, and I'd say so.",
          keyPoints: [
            'Stub store that throws; assert both configurations',
            'Staging chaos check as the real proof',
            'Honest: reasoned from code, not observed',
          ],
        },
        {
          id: 'aapi-ratelimit-fail-4',
          kind: 'mcq',
          bridge: 'One more angle on where the limiter lives.',
          interviewer: 'Which statement about where to enforce rate limits is most accurate?',
          options: [
            { text: 'App-level limiting is the last line of defence; an edge rule (WAF or gateway) stops abuse before it costs app CPU and a Redis round trip', why: 'Correct. The app limiter here runs after body parsing and costs a Redis call per request, so a flood of large bodies is parsed before it is rejected.' },
            { text: 'App-level limiting is always sufficient', why: 'It protects the app but only after parsing and a Redis hop.' },
            { text: 'Edge limiting makes app limiting harmful', why: 'They complement each other; per-route and per-account rules need app knowledge.' },
            { text: 'Limits should only be set per user, never per IP', why: 'Before authentication you only have the IP, which is why the global limiter keys on it.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Decide per limiter whether it fails open or closed, and test both.',
    },

    // ---------------------------------------------------------------- 11
    {
      id: 'aapi-shutdown',
      title: 'Graceful shutdown on a deploy',
      level: 'deep',
      setup: 'ECS replaces tasks during a rolling deploy. The interviewer asks what your process does on SIGTERM.',
      steps: [
        {
          id: 'aapi-shutdown-1',
          kind: 'open',
          interviewer: 'How does graceful shutdown work, and what is missing?',
          modelAnswer:
            "On SIGTERM or SIGINT, index.ts calls server.close(), which stops accepting new connections and, on Node 19 and later, also closes idle keep-alive connections; its callback fires when in-flight requests finish. Then pool.end() for Postgres, redis.disconnect(), log, and exit 0. A 10-second setTimeout with unref is a watchdog that force-exits with code 1. The Dockerfile uses exec-form CMD so Node is PID 1 and actually receives the signal.\n\nWhat's missing: no pre-close delay. The ALB deregistration delay is 30 seconds, but SIGTERM arrives right away, so a few requests routed in that window can hit a closed listener and become 502s. The usual fix is failing readiness first, sleeping a few seconds, then closing. Also no re-entrancy guard, and disconnect() instead of quit() drops pending commands.",
          keyPoints: [
            'server.close() semantics incl. Node 19+ idle-connection reaping',
            'Watchdog with unref; exec-form CMD so Node is PID 1',
            'Gap: no pre-close delay vs ALB deregistration delay',
            'Smaller gaps: re-entrancy, disconnect vs quit',
          ],
          code: {
            lang: 'typescript',
            caption: 'backend/src/index.ts:39-70, abridged. Note the watchdog is registered after close() and unref()d.',
            source: `const shutdown = (signal: string) => {
  logger.info(\`\${signal} received, shutting down gracefully\`);
  server.close(async (closeError) => {
    await pool.end();
    redis.disconnect();
    process.exit(closeError ? 1 : 0);
  });
  setTimeout(() => {
    logger.error("Graceful shutdown timed out, forcing exit");
    process.exit(1);
  }, 10_000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));`,
          },
        },
        {
          id: 'aapi-shutdown-2',
          kind: 'mcq',
          bridge: 'Explain the Docker detail you mentioned.',
          interviewer: 'Why does exec-form CMD matter for graceful shutdown?',
          options: [
            { text: 'In shell form /bin/sh is PID 1 and may not forward SIGTERM, so Node would be killed after the stop timeout without running its handler', why: 'Correct. Exec form (JSON array) starts node directly as PID 1, and the app registers its own SIGTERM handler.' },
            { text: 'Exec form makes the container start faster', why: 'Start time is not the reason.' },
            { text: 'Shell form disables environment variables', why: 'Env vars work in both forms; shell form only adds variable expansion in the command line.' },
            { text: 'Exec form enables Node to reap zombie processes', why: 'Reaping is a PID 1 init duty that Node does not do; tini or docker --init provides it. This app spawns no children.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-shutdown-3',
          kind: 'open',
          bridge: 'A different gap: idle connections. Think about the ALB.',
          interviewer: 'Is there a timing mismatch between Node and the ALB that can cause 502s even when nothing is deploying?',
          modelAnswer:
            "Plausibly, yes. Node's keepAliveTimeout defaults to 5 seconds, and the ALB idle timeout defaults to 60 seconds. AWS documents that if the application closes the connection ungracefully, the ALB can send a request on a connection that is already closing and return a 502, and recommends the application's idle timeout be larger than the ALB's. So I'd set keepAliveTimeout above 60 seconds, 65 is the usual choice, and headersTimeout a little above that. The repo doesn't set either.\n\nI'd flag it as a plausible source of sporadic 502s on bursty low traffic, but I wouldn't claim it's happening without ALB access logs showing 502s with a target-closed signature.",
          keyPoints: [
            'Node keepAliveTimeout default 5 s vs ALB idle timeout default 60 s (both from docs)',
            'AWS recommends app idle timeout larger than the ALB\'s',
            'Fix: keepAliveTimeout above 60 s and headersTimeout slightly above that',
            'Hedged: plausible, not proven for this app',
          ],
        },
        {
          id: 'aapi-shutdown-4',
          kind: 'code-fill',
          bridge: 'Make the change.',
          interviewer: 'Fill in the keep-alive setting that sits above the ALB default idle timeout.',
          lang: 'typescript',
          template: `const server = app.listen(config.PORT);
server.keepAliveTimeout = ___;
server.headersTimeout = 66_000;`,
          blanks: [['65_000', '65000']],
          explanation:
            'The ALB default idle timeout is 60 s, so the app must hold idle connections longer: 65 s is the common choice, in milliseconds. headersTimeout is conventionally set slightly above keepAliveTimeout. Neither is set in AstriX today.',
        },
        {
          id: 'aapi-shutdown-5',
          kind: 'open',
          bridge: 'And your watchdog is 10 seconds. Is that right?',
          interviewer: 'ECS gives containers 30 seconds by default. A 20-second request is in flight when SIGTERM arrives. What happens?',
          modelAnswer:
            "My watchdog cuts it at 10 seconds with exit code 1, even though ECS would have allowed 30. The ECS task definition doesn't set stopTimeout in this repo, so the default of 30 seconds applies before SIGKILL; the maximum you can set on Fargate is 120. For an API whose requests are sub-second, 10 seconds is fine and stricter than ECS, which is safe.\n\nIf I had long requests I'd align the watchdog to a bit under the stop timeout and set stopTimeout explicitly, so the two numbers are visible together in the infra code instead of implicit.",
          keyPoints: [
            'Watchdog 10 s vs ECS default stopTimeout 30 s, max 120 s',
            'Watchdog is stricter, so safe for fast requests',
            'Make both numbers explicit and consistent',
          ],
        },
      ],
      takeaway: 'Graceful shutdown is a handshake with the load balancer; closing fast without telling it first still drops requests.',
    },

    // ---------------------------------------------------------------- 12
    {
      id: 'aapi-health',
      title: 'Health checks: liveness versus readiness',
      level: 'deep',
      setup: 'One /health endpoint pings Postgres and Redis, and two systems call it.',
      steps: [
        {
          id: 'aapi-health-1',
          kind: 'open',
          interviewer: 'Describe your /health endpoint. Is it liveness or readiness?',
          modelAnswer:
            "GET /health does a real SELECT 1 against Postgres and a Redis PING in parallel, never throws, and returns 200 OK or 503 DEGRADED with per-dependency status. It skips the global limiter. Two things call it: the ALB target-group check and the ECS container health check, which runs a BusyBox wget inside the container since alpine has no curl.\n\nSo it's a readiness-style check, and the problem is the container health check drives restarts. If Redis has a blip, enough consecutive failures mark the container unhealthy and ECS replaces tasks, so a dependency outage becomes a restart storm. The right design is two endpoints: a liveness one that only proves the process answers, used by the container check, and a readiness one with dependency probes, used by the ALB so traffic is shed without killing tasks.",
          keyPoints: [
            'Deep check: SELECT 1 and PING in parallel, 200 or 503',
            'Two consumers: ALB and ECS container health check',
            'Readiness semantics driving restarts = restart storm risk',
            'Split into liveness and readiness endpoints',
          ],
          code: {
            lang: 'typescript',
            caption: 'Sketch of the split, not in the repo. The container check calls /livez; the ALB calls /readyz.',
            source: `app.get("/livez", (_req, res) => {
  res.status(200).json({ status: "OK" });
});

app.get("/readyz", async (_req, res) => {
  const withTimeout = <T,>(p: Promise<T>, ms = 1000) =>
    Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

  const [pgOk, redisOk] = await Promise.all([
    withTimeout(db.execute(sql\`SELECT 1\`)).then(() => true, () => false),
    withTimeout(redis.ping()).then(() => true, () => false),
  ]);
  res.status(pgOk && redisOk ? 200 : 503).json({ postgres: pgOk, redis: redisOk });
});`,
          },
        },
        {
          id: 'aapi-health-2',
          kind: 'mcq',
          bridge: 'Kubernetes names these concepts. Use them precisely.',
          interviewer: 'In Kubernetes terms, what should happen when a readiness probe fails?',
          options: [
            { text: 'The pod stays running but is removed from the Service endpoints so it receives no traffic', why: 'Correct, per the Kubernetes probe docs: a failed readiness probe removes the pod IP from matching Services. A failed liveness probe is what restarts the container.' },
            { text: 'The container is restarted', why: 'That is a liveness probe failure.' },
            { text: 'The deployment is rolled back', why: 'Probes do not trigger rollbacks by themselves.' },
            { text: 'Nothing; readiness only affects startup logs', why: 'It actively gates traffic.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-health-3',
          kind: 'open',
          bridge: 'Put numbers on the blast radius.',
          interviewer: 'The ALB checks every 30 s with an unhealthy threshold of 3. Redis dies. How long until traffic stops, and what else happens?',
          modelAnswer:
            "Three consecutive failures at a 30-second interval is about 90 seconds until the ALB marks the target unhealthy, and if all targets go at once the ALB returns 503 to everyone. In parallel the ECS container check, also 30 seconds with 3 retries, marks containers unhealthy, so ECS starts replacing tasks. The replacements come up, pass the Postgres probe, fail health again because Redis is still down, and cycle.\n\nBut note that before any of that, the global limiter already fails closed, so API requests are 500s from the first second. The health design makes recovery worse, but the limiter is what causes the outage. I'd shorten the interval if I wanted quicker shedding, at the cost of more probe traffic.",
          keyPoints: [
            '3 x 30 s = about 90 s to unhealthy',
            'Replacement tasks cycle while the dependency is down',
            'The fail-closed limiter causes errors immediately, independent of health',
          ],
        },
        {
          id: 'aapi-health-4',
          kind: 'oneword',
          bridge: 'Name the thing the probes themselves are missing.',
          interviewer:
            'Your probes do SELECT 1 and PING with no bound on how long they wait. What should each probe have so a hung dependency becomes a fast 503?',
          accepted: ['timeout', 'a timeout', 'timeouts', 'time limit'],
          explanation:
            'A timeout. Without one a hung dependency makes /health slow instead of failing fast, and the ALB\'s own 5 s check timeout fails the probe anyway. pg has no connectionTimeoutMillis configured here, and ioredis retries per maxRetriesPerRequest.',
        },
      ],
      takeaway: 'Liveness asks "should I be restarted"; readiness asks "should I get traffic". Mixing them turns an outage into a restart storm.',
    },

    // ---------------------------------------------------------------- 13
    {
      id: 'aapi-logging',
      title: 'Structured logging and redaction',
      level: 'core',
      setup: 'pino and pino-http write JSON to stdout; ECS ships it to CloudWatch.',
      steps: [
        {
          id: 'aapi-logging-1',
          kind: 'open',
          interviewer: 'How does logging work, and how do you keep secrets out of logs?',
          modelAnswer:
            "pino writes structured JSON in every environment, so local output matches what lands in CloudWatch through the ECS awslogs driver. pino-http logs one line per request on completion with the serialised request and response, response time and a request ID, and attaches req.log, a child logger, so any code that uses it carries the correlation ID.\n\nThe risk is that default serializers include request headers, which would put bearer tokens and refresh cookies in CloudWatch. So the logger has redaction paths for req.headers.authorization, req.headers.cookie and res.headers set-cookie, replaced with [Redacted], and a unit test that injects a writable destination and asserts it. Bodies aren't logged. Weaknesses: no LOG_LEVEL env var, /health is logged on every check, and a lot of service code uses the base logger so correlation is lost.",
          keyPoints: [
            'Structured JSON everywhere; CloudWatch via awslogs',
            'req.log child logger carries the request ID',
            'Redaction paths plus a test with a writable destination',
            'Gaps: LOG_LEVEL, health noise, base-logger usage in services',
          ],
        },
        {
          id: 'aapi-logging-2',
          kind: 'code-fill',
          bridge: 'Show me the path syntax for the cookie header.',
          interviewer: 'The response header is hyphenated. Fill in the redact path for the Set-Cookie response header.',
          lang: 'typescript',
          template: `const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  ___,
];
const logger = pino({ redact: { paths: REDACT_PATHS, censor: "[Redacted]" } });`,
          blanks: [['\'res.headers["set-cookie"]\'', '"res.headers[\\"set-cookie\\"]"', '`res.headers["set-cookie"]`']],
          explanation:
            'Pino redaction paths use bracket notation for keys containing hyphens, as the pino redaction docs state. The repo writes it as a single-quoted string containing double quotes: \'res.headers["set-cookie"]\'.',
        },
        {
          id: 'aapi-logging-3',
          kind: 'mcq',
          bridge: 'A reviewer prefers a different approach.',
          interviewer: 'Why is an allow-list of logged headers safer than a redaction deny-list?',
          options: [
            { text: 'A deny-list fails open: a new sensitive header gets logged until someone remembers to add it', why: 'Correct. Allow-listing logs only known-safe fields so new headers are excluded by default.' },
            { text: 'Redaction paths cannot match nested keys', why: 'They can; pino supports nested paths and wildcards.' },
            { text: 'Allow-lists make logging faster than any redaction', why: 'Redaction on fixed paths adds small overhead per pino docs; speed is not the main argument.' },
            { text: 'pino forbids redaction in production', why: 'Redaction is a supported production feature.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-logging-4',
          kind: 'open',
          bridge: 'Now the request ID, which you wrote a small helper for.',
          interviewer: 'How do request IDs work here, and why validate an incoming x-request-id?',
          modelAnswer:
            "The genReqId callback calls resolveRequestId: if the incoming x-request-id matches a regex of letters, digits, underscore and hyphen up to 64 characters, it's reused; otherwise I generate crypto.randomUUID(). The ID is set as the x-request-id response header and becomes req.id in every log line, so a user can quote it and I can filter on it in CloudWatch Logs Insights.\n\nValidation is because the ID is echoed into logs. pino escapes JSON, so breakout is already handled, but the regex bounds length and rules out control characters for any line-oriented consumer. The default of pino-http is an integer counter per process, which collides across tasks and restarts, so a UUID is better. The limits: the browser can neither send nor read it today, since it's not in allowedHeaders or exposedHeaders, and it isn't propagated to Resend or Google.",
          keyPoints: [
            'Reuse safe incoming ID, otherwise randomUUID',
            'Echo as response header; req.id in every log line',
            'Why validate: bound length, no control characters',
            'pino-http default is a per-process counter (from its README)',
            'Gap: not in allowedHeaders or exposedHeaders',
          ],
        },
      ],
      takeaway: 'Redact at the logger so no call site can forget, and treat any client-supplied value in a log line as untrusted.',
    },

    // ---------------------------------------------------------------- 14
    {
      id: 'aapi-metrics',
      title: 'Debug: the HTTP metrics middleware',
      level: 'deep',
      setup: 'You added a duration histogram and an in-flight gauge. A week later the gauge never goes back to zero and Prometheus memory grows.',
      steps: [
        {
          id: 'aapi-metrics-1',
          kind: 'code-bug',
          interviewer: 'Why does http_requests_in_flight drift upward over time? Find the line.',
          code: {
            lang: 'typescript',
            caption: 'Abridged from backend/src/app.ts:66-86.',
            source: `app.use((req: Request, res: Response, next) => {
  httpRequestsInFlight.inc();
  const endTimer = httpRequestDuration.startTimer({ method: req.method });

  res.on("finish", () => {
    httpRequestsInFlight.dec();
    const route = req.route ? \`\${req.baseUrl}\${req.route.path}\` : req.path;
    endTimer({ route, status_code: res.statusCode });
  });

  next();
});`,
          },
          bugLines: [5],
          explanation:
            'finish fires only when the response was handed to the OS. If the client disconnects first, Node emits close but not finish, so inc() ran and dec() never does. I confirmed this with a local Node 20 script: an aborted request logged only close; a normal one logged finish then close. The Node docs describe close as firing when the response completes or the connection ends prematurely. Use close.',
          fixedSource: `app.use((req: Request, res: Response, next) => {
  httpRequestsInFlight.inc();
  const endTimer = httpRequestDuration.startTimer({ method: req.method });

  res.on("close", () => {
    httpRequestsInFlight.dec();
    const route = req.route ? \`\${req.baseUrl}\${req.route.path}\` : "unmatched";
    endTimer({ route, status_code: res.statusCode });
  });

  next();
});`,
        },
        {
          id: 'aapi-metrics-2',
          kind: 'code-bug',
          bridge: 'Same middleware, second symptom: memory in Prometheus.',
          interviewer: 'A scanner hits thousands of random URLs. Which line creates unbounded time series?',
          code: {
            lang: 'typescript',
            caption: 'The label computation in isolation.',
            source: `res.on("close", () => {
  httpRequestsInFlight.dec();
  const route = req.route ? \`\${req.baseUrl}\${req.route.path}\` : req.path;
  endTimer({ route, status_code: res.statusCode });
});`,
          },
          bugLines: [3],
          explanation:
            'For unmatched routes (404s, and 429s from the global limiter) req.route is undefined, so the label falls back to the raw path. Each distinct path becomes a new histogram series (times the buckets), and a literal /api/workspace/<uuid> from a 429 also leaks in. Prometheus guidance is to keep label cardinality low. Use a constant like "unmatched" for the fallback.',
          fixedSource: `res.on("close", () => {
  httpRequestsInFlight.dec();
  const route = req.route ? \`\${req.baseUrl}\${req.route.path}\` : "unmatched";
  endTimer({ route, status_code: res.statusCode });
});`,
        },
        {
          id: 'aapi-metrics-3',
          kind: 'open',
          bridge: 'Explain why a label can hurt that much.',
          interviewer: 'Why is high cardinality dangerous, and how would you prove the bug before fixing it?',
          modelAnswer:
            "Every unique label combination is its own time series, held in memory in the process and in Prometheus, with its own storage and query cost. A histogram multiplies that by the number of buckets plus sum and count. Raw paths or ids make the set unbounded, so a scanner can grow memory without limit. Prometheus' own instrumentation guidance is to keep cardinality low and add labels deliberately.\n\nTo prove it, a failing test: request /api/does-not-exist-123, then read the registry text and assert that string doesn't appear as a route label. It fails today. Then apply the constant fallback. For the gauge, a supertest case that aborts a request mid-flight and asserts the in-flight value returns to its starting number.",
          keyPoints: [
            'Each label set is a series; histograms multiply by buckets',
            'Unbounded values (paths, ids) grow without limit',
            'Test: scrape registry text after a 404 and assert the label',
            'Test the gauge with an aborted request',
          ],
        },
        {
          id: 'aapi-metrics-4',
          kind: 'mcq',
          bridge: 'Now the bigger question: what is it good for?',
          interviewer: 'Why does AstriX use a histogram for latency rather than a summary?',
          options: [
            { text: 'Histogram buckets can be aggregated across instances and quantiles computed with histogram_quantile on the server; summary quantiles cannot be meaningfully aggregated', why: 'Correct, per the Prometheus histograms and summaries guide. With several ECS tasks, aggregation matters.' },
            { text: 'Summaries are not supported by prom-client', why: 'prom-client supports Summary; the reason is aggregation, not availability.' },
            { text: 'Histograms are always more accurate than summaries', why: 'Histogram accuracy depends on bucket layout; the error is controlled in the observed-value dimension.' },
            { text: 'Histograms need no bucket choice', why: 'Classic histograms need buckets suited to the expected range, here 10 ms to 10 s bracketing the 1 s p95 target.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Instrumentation has bugs too: count with the event that always fires, and never label with unbounded values.',
    },

    // ---------------------------------------------------------------- 15
    {
      id: 'aapi-metrics-endpoint',
      title: 'The /metrics endpoint and what to alert on',
      level: 'core',
      setup: 'prom-client exposes default and custom metrics, and nothing scrapes them yet.',
      steps: [
        {
          id: 'aapi-metrics-endpoint-1',
          kind: 'open',
          interviewer: 'What metrics do you expose, and how is /metrics protected?',
          modelAnswer:
            "prom-client on a dedicated Registry, with default process metrics, so CPU, memory, GC and event-loop lag, plus a request-duration histogram labelled by method, route and status code with buckets from 10 ms to 10 s, an in-flight gauge, and three Postgres pool gauges, total, idle and waiting, sampled at scrape time with collect(). A dedicated registry means tests can import the app repeatedly without already-registered errors.\n\n/metrics is outside the API base path because a scraper has no JWT, and it's gated by a bearer token, METRICS_AUTH_TOKEN, which the production config check makes mandatory. Honest limits: nothing scrapes it, the comparison is a plain string compare rather than timingSafeEqual, and it's reachable on the public ALB behind only that token.",
          keyPoints: [
            'Dedicated registry; default metrics plus request and pool metrics',
            'collect() for values sampled at scrape time',
            'Token mandatory in production via findProductionConfigProblems',
            'No scraper provisioned; public ALB reachability',
          ],
        },
        {
          id: 'aapi-metrics-endpoint-2',
          kind: 'code-fill',
          bridge: 'Show me how a point-in-time gauge is written.',
          interviewer: 'Complete the gauge so the pool\'s waiting count is read when Prometheus scrapes.',
          lang: 'typescript',
          template: `new client.Gauge({
  name: "pg_pool_waiting_count",
  help: "Number of queued requests waiting for a Postgres client",
  ___() {
    this.set(pool.waitingCount);
  },
  registers: [registry],
});`,
          blanks: [['collect']],
          explanation:
            'A collect function runs on each scrape. The prom-client README says to use it for point-in-time observations and warns against arrow functions for collect, because `this` must be the gauge; the repo uses the method shorthand correctly.',
        },
        {
          id: 'aapi-metrics-endpoint-3',
          kind: 'open',
          bridge: 'If it were wired to Prometheus tomorrow, what would you alert on?',
          interviewer: 'What would you alert on first, and why?',
          modelAnswer:
            "pg_pool_waiting_count above zero for a sustained period, first. It's the leading indicator: queries queue for a connection before latency visibly explodes. Then the 5xx ratio from status_code, p95 and p99 of the duration histogram by route, event-loop lag for CPU starvation such as password hashing or big JSON parsing, and heap trending up for leaks.\n\nThat's the RED method for the request path, rate, errors, duration, and USE for resources, utilisation, saturation, errors, for the pool and CPU. I'd note that the in-flight gauge isn't trustworthy until the close-versus-finish bug is fixed. And today none of this is wired: the only alarms in the repo are ALB-level, for 5xx rate and unhealthy hosts.",
          keyPoints: [
            'Pool waiting count as the early saturation signal',
            'RED for requests, USE for resources',
            'Fix the in-flight bug before alerting on it',
            'Honest: only ALB alarms exist today',
          ],
        },
        {
          id: 'aapi-metrics-endpoint-4',
          kind: 'oneword',
          bridge: 'Quick vocabulary check.',
          interviewer: 'What is the name for the number of unique label combinations a metric has, the thing that must stay bounded?',
          accepted: ['cardinality', 'label cardinality'],
          explanation:
            'Cardinality. Prometheus counts every distinct label set as a separate time series, each with memory, CPU and disk cost. Its instrumentation guide suggests keeping most metrics at low cardinality.',
        },
      ],
      takeaway: 'Metrics tell you that something is wrong; logs explain it; traces show where. Alert on saturation before latency.',
    },

    // ---------------------------------------------------------------- 16
    {
      id: 'aapi-config',
      title: 'Config validation and fail-fast boot',
      level: 'core',
      setup: 'Dev defaults make local setup easy and would be silent failures in production.',
      steps: [
        {
          id: 'aapi-config-1',
          kind: 'open',
          interviewer: 'How do you validate configuration and handle environment differences?',
          modelAnswer:
            "Two layers. getEnv makes a variable required unless a default is given, so a missing JWT secret crashes at import. Dev-friendly defaults exist, like FRONTEND_ORIGIN pointing at localhost. In production each default is a silent failure, so findProductionConfigProblems(process.env) runs at startup, only when NODE_ENV is production. It requires DATABASE_URL, REDIS_URL, RESEND_API_KEY, METRICS_AUTH_TOKEN, FRONTEND_ORIGIN and two frontend URLs, treats the Terraform placeholder CHANGE_ME as unset, and rejects localhost URLs. It returns all problems, logs them and exits 1.\n\nIt's a pure function of env, so it's unit-tested without mutating process.env. In the cloud, values come from SSM Parameter Store through ECS secrets. Gaps: no schema, so Number('abc') gives NaN for pool size, and CHANGE_ME isn't checked for the JWT or Google secrets.",
          keyPoints: [
            'getEnv: required unless a default is passed',
            'Production check: required keys, placeholder, localhost',
            'Returns all problems; pure function; tested',
            'Gaps: no types or ranges; CHANGE_ME slips through for JWT and Google',
          ],
        },
        {
          id: 'aapi-config-2',
          kind: 'mcq',
          bridge: 'Walk me through a subtle case.',
          interviewer:
            'getEnv("X") is called with X set to an empty string in the environment and no default. What does it return?',
          options: [
            { text: 'An empty string; getEnv only throws when the variable is undefined', why: 'Correct. process.env.X = "" is not undefined, so it is treated as set. Production-config uses !env[key], which does treat empty as missing, so the two mechanisms disagree.' },
            { text: 'It throws, because empty counts as missing', why: 'Only the production-config check treats empty as missing.' },
            { text: 'undefined', why: 'getEnv returns the raw string.' },
            { text: 'NaN', why: 'No numeric coercion happens inside getEnv; callers do it.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-config-3',
          kind: 'open',
          bridge: 'What would you replace it with?',
          interviewer: 'Why not one Zod schema for the whole environment, and what would it look like?',
          modelAnswer:
            "I'd do that now. One schema would coerce numbers with a sane range, validate URLs, mark production-required keys and export a typed config, replacing both getEnv and the problem list. It grew incrementally, which is why it's two mechanisms.\n\nA sketch is a base object plus a refinement for production: superRefine checks that required keys are present and not the CHANGE_ME placeholder, and that URLs aren't localhost. I'd keep the pure-function shape, safeParse on an env object passed in, so it stays unit-testable. The downside of validating at import is that a test needs the env set before the first import, which is why the repo has a test env setup file.",
          keyPoints: [
            'One typed schema replaces two mechanisms',
            'Coercion and ranges fix the NaN pool-size case',
            'Keep it a pure function of env',
            'Import-time validation needs env set before import in tests',
          ],
          code: {
            lang: 'typescript',
            caption: 'Sketch, not in the repo.',
            source: `const Env = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  PG_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(15),
  DATABASE_URL: z.string().default(""),
  METRICS_AUTH_TOKEN: z.string().optional(),
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== "production") return;
  for (const key of ["DATABASE_URL", "METRICS_AUTH_TOKEN"] as const) {
    const v = env[key];
    if (!v || v === "CHANGE_ME") {
      ctx.addIssue({ code: "custom", path: [key], message: "is not set" });
    }
  }
});

export const parseEnv = (env: NodeJS.ProcessEnv) => Env.safeParse(env);`,
          },
        },
      ],
      takeaway: 'Make dangerous defaults impossible in production, and report every problem at once.',
    },

    // ---------------------------------------------------------------- 17
    {
      id: 'aapi-status',
      title: 'Status codes and the error envelope',
      level: 'core',
      setup: 'The interviewer notices the API answers 401 for a non-member of a workspace and has several error shapes.',
      steps: [
        {
          id: 'aapi-status-1',
          kind: 'open',
          interviewer: 'You return 401 when a user is not a member of a workspace. Is that right?',
          modelAnswer:
            "Not strictly. 401 means unauthenticated, and this user is authenticated but not allowed, which is 403. getMemberRoleInWorkspace throws UnauthorizedException for a non-member, while roleGuard correctly throws 403 for an insufficient role. It matters because a client with a global 401 interceptor that tries a refresh will treat a plain permission failure like an expired token and waste a refresh and rotation.\n\nThere's also an existence oracle: a nonexistent workspace gives 404 while an existing one you're not in gives 401. UUIDv4 ids aren't guessable, so the risk is low, but the cleaner design returns 404 for both, hiding existence. I left it because the client and contract tests encode current behaviour, so it's a breaking change that should go through them.",
          keyPoints: [
            '401 = who are you; 403 = I know you, not allowed',
            'Client refresh interceptor reacts badly to a permission 401',
            '404 vs 401 is an existence oracle; 404 for both is conservative',
            'Breaking change: go through the contract tests',
          ],
        },
        {
          id: 'aapi-status-2',
          kind: 'mcq',
          bridge: 'What about duplicates?',
          interviewer: 'A user tries to join a workspace they already belong to. Which status is the standard answer, and what does AstriX return?',
          options: [
            { text: '409 Conflict is the usual choice; AstriX has no ConflictException and returns 400', why: 'Correct per the source guide: the Postgres unique violation 23505 is caught in member.service and converted to a BadRequestException.' },
            { text: '404, because the join no longer exists', why: 'The resource exists; the request conflicts with current state.' },
            { text: '500, because the database rejected it', why: 'It would be a 500 only if the service did not catch the 23505 code.' },
            { text: '204, because nothing changed', why: 'Treating it as success would hide the conflict from the client.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-status-3',
          kind: 'open',
          bridge: 'You listed several error shapes earlier. Fix that.',
          interviewer: 'What shapes can a client receive, and what would you converge on?',
          modelAnswer:
            "Today: AppError gives message plus errorCode; Zod gives message, an errors array and errorCode; malformed JSON gives only message; the 404 handler gives error and message; route limiters give just error; the global limiter gives a plain-text default; unexpected exceptions give message and error; and refresh failures give a bare message. So the client has to be defensive, reading message or error.\n\nI'd converge on RFC 9457 problem details, application/problem+json, with type, title, status, detail and instance, plus an extension member for the Zod field errors and my errorCode. One envelope means one client parser. It's a breaking change, so I'd version it, not flip it, and I'd make the limiters use a custom message or handler so they use the same shape.",
          keyPoints: [
            'List at least five distinct shapes',
            'RFC 9457 members: type, title, status, detail, instance',
            'Extensions for field errors and the existing errorCode',
            'Version the change; limiters need message or handler',
          ],
        },
        {
          id: 'aapi-status-4',
          kind: 'oneword',
          bridge: 'A vocabulary check on creation responses.',
          interviewer:
            'Task create returns 200 today, while workspace and project create return 201. What response header should a 201 response carry to point at the new resource?',
          accepted: ['location', 'Location header', 'the location header'],
          explanation:
            'Location. A 201 Created response should identify the new resource with a Location header. None of the create endpoints set it, and task create is the odd one at 200; the load-test checks even encode this inconsistency.',
        },
      ],
      takeaway: 'Status codes and error shapes are a contract; fix them with a versioned change and the contract tests as a net.',
    },

    // ---------------------------------------------------------------- 18
    {
      id: 'aapi-rest-pagination',
      title: 'RPC-style URLs and pagination',
      level: 'core',
      setup: 'Paths like /workspace/create/new and offset pagination on lists.',
      steps: [
        {
          id: 'aapi-rest-pagination-1',
          kind: 'open',
          interviewer: 'Your URLs look RPC-style. Why not REST?',
          modelAnswer:
            "It's historical and I'm upfront about it. The API was ported from a Mongo-backed Express app and the client already depended on those paths, so during the Postgres migration I kept the wire contract identical and pinned it with a contract e2e test. Verbs and status codes are used properly, so it's roughly Richardson level 2, but the paths put verbs in the URL and repeat workspaceId on every child route.\n\nThat repetition has a purpose: the controller authorises against the workspace before touching the resource, and services scope every query by workspaceId, which is my tenant isolation. If I could version it, I'd move to /workspaces/:wid/projects, PATCH for partial updates, 201 with Location on creates and 204 on deletes, as a parallel /v2 with a deprecation window.",
          keyPoints: [
            'Honest origin: Mongo-era contract preserved on purpose',
            'Contract e2e test pinned the shapes',
            'workspaceId in every URL supports tenant scoping',
            'Parallel /v2 with deprecation, not an in-place break',
          ],
        },
        {
          id: 'aapi-rest-pagination-2',
          kind: 'open',
          bridge: 'Tell me about pagination, with its limits.',
          interviewer: 'How does pagination work here, and where does it fall over?',
          modelAnswer:
            "Offset pagination. paginationQuerySchema coerces pageSize, 1 to 100, default 10, and pageNumber, minimum 1. The service computes skip as pageNumber minus one times pageSize, runs LIMIT and OFFSET, and a second count query for totals. It's simple and supports jump-to-page, which a table UI wants.\n\nProblems: cost grows with offset because Postgres produces and discards the skipped rows, results can shift under concurrent writes so rows repeat or vanish between pages, and the count scans all matching rows. The task list also orders only by createdAt descending, so rows with equal timestamps can swap across pages; adding id as a tiebreaker fixes that. At tens or hundreds of tasks per workspace it's fine. For big tables I'd use keyset pagination.",
          keyPoints: [
            'Offset + count query; pageSize capped at 100',
            'Cost grows with offset; unstable under writes',
            'Missing tiebreaker on createdAt',
            'Keyset as the scale answer',
          ],
        },
        {
          id: 'aapi-rest-pagination-3',
          kind: 'code-fill',
          bridge: 'Show me keyset.',
          interviewer: 'Fill in the ordering so the cursor query is deterministic when timestamps tie.',
          lang: 'sql',
          template: `SELECT id, title, created_at
FROM tasks
WHERE workspace_id = $1
  AND (created_at, id) < ($2, $3)
ORDER BY created_at DESC, ___ DESC
LIMIT 20;`,
          blanks: [['id', 't.id', 'tasks.id']],
          explanation:
            'A composite sort (created_at, id) with a matching row comparison gives a total order, so ties cannot swap between pages, and with a composite index the cost per page stays constant regardless of depth. You lose jump-to-page and an exact total.',
        },
        {
          id: 'aapi-rest-pagination-4',
          kind: 'mcq',
          bridge: 'One more on idempotency of the verbs.',
          interviewer: 'Which statement about HTTP method idempotency fits AstriX?',
          options: [
            { text: 'A second DELETE leaves the same server state as the first, though it returns 404 instead of 200; POST creates are not idempotent', why: 'Correct. Idempotent refers to server state, not the response. deleteTaskService throws NotFound when nothing was deleted.' },
            { text: 'DELETE is not idempotent because the second call returns a different status', why: 'Idempotency is about the effect on server state, not response equality.' },
            { text: 'POST is idempotent when the body is identical', why: 'Not by definition; two identical task creates here make two tasks.' },
            { text: 'PATCH is guaranteed idempotent', why: 'PATCH is not guaranteed idempotent.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Name the historical reason, the trade-off it bought you, and the migration you would run.',
    },

    // ---------------------------------------------------------------- 19
    {
      id: 'aapi-idempotency',
      title: 'Idempotency keys for create endpoints',
      level: 'deep',
      setup: 'A mobile client retries a POST after a timeout and ends up with two tasks.',
      steps: [
        {
          id: 'aapi-idempotency-1',
          kind: 'open',
          interviewer: 'How would you make create endpoints idempotent?',
          modelAnswer:
            "Today they aren't: generateTaskCode is random and there's no natural unique key, so a retried POST makes two tasks. For creates I'd support an Idempotency-Key header. Middleware builds a Redis key from the user id and the header and does SET NX with an expiry. If it wins, the request proceeds and the response is stored under that key on completion. If the key exists and is complete, the stored response is replayed. If it's still in progress, return 409. I'd also hash the body and reject the same key with a different payload.\n\nWhere a natural key exists, a unique index is better: the workspace member unique constraint makes joining race-safe, and I catch Postgres 23505 and return a friendly error.",
          keyPoints: [
            'No natural key on tasks, so retries duplicate',
            'Key = user + header; SET NX EX; store the response; replay',
            'Hash the body; reject mismatched reuse',
            'Prefer unique constraints when a natural key exists',
          ],
          code: {
            lang: 'typescript',
            caption: 'Sketch of the claim step, not in the repo. A real version also stores and replays the response.',
            source: `export const idempotency = (ttlSeconds = 86400): RequestHandler =>
  async (req, res, next) => {
    const key = req.header("Idempotency-Key");
    if (!key) return next();

    const redisKey = \`idem:\${req.user!.id}:\${key}\`;
    const claimed = await redis.set(redisKey, "in-progress", "EX", ttlSeconds, "NX");
    if (claimed === "OK") return next();

    return res.status(409).json({ message: "Request with this key is in progress or done" });
  };`,
          },
        },
        {
          id: 'aapi-idempotency-2',
          kind: 'open',
          bridge: 'What is the failure mode of keeping it only in Redis?',
          interviewer: 'Where can the Redis approach go wrong?',
          modelAnswer:
            "A crash between running the request and storing its response leaves an in-progress key, so a retry gets 409 until the TTL expires. A shorter TTL for the in-progress marker helps. There's also the window where the write committed in Postgres but the Redis update didn't happen, so the retry would run again and duplicate.\n\nFor exactly-once behaviour I'd put the idempotency record in Postgres in the same transaction as the business write. Then they commit or roll back together and there's no window. It costs a table and a cleanup job, and it's worth it for payments-like operations; for a task tracker the Redis version is a reasonable first step.",
          keyPoints: [
            'Crash leaves an in-progress marker until TTL',
            'Redis and Postgres writes are not atomic together',
            'Postgres record in the same transaction removes the window',
          ],
        },
        {
          id: 'aapi-idempotency-3',
          kind: 'mcq',
          bridge: 'A UI-side question.',
          interviewer: 'Do browsers automatically retry POST requests, and does that change your design?',
          options: [
            { text: 'Not automatically, but users double-click and flaky networks drop responses, so a disabled button plus server-side idempotency covers both', why: 'Correct. Neither layer alone is enough: the UI prevents most duplicates, the server makes retries safe.' },
            { text: 'Yes, browsers always retry POST, so the server must dedupe by body hash only', why: 'Browsers do not blanket-retry POSTs.' },
            { text: 'No, so idempotency is unnecessary', why: 'Double submits, proxies and mobile clients still produce duplicates.' },
            { text: 'Only HTTP/2 clients retry', why: 'Retry behaviour is not tied to the HTTP version in this way.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aapi-idempotency-4',
          kind: 'oneword',
          bridge: 'The header name, once more for the record.',
          interviewer: 'What is the conventional request header name for client-supplied retry-safety tokens on POST?',
          accepted: ['Idempotency-Key', 'idempotency key', 'idempotencykey'],
          explanation:
            'Idempotency-Key. It is a widely used convention (and an IETF draft), not part of core HTTP. Treat it as client-generated, scope it per user so keys cannot collide across accounts.',
        },
      ],
      takeaway: 'Idempotency is a server contract: claim the key atomically, replay the stored response, and make the claim and the write commit together if it matters.',
    },

    // ---------------------------------------------------------------- 20
    {
      id: 'aapi-loadtest',
      title: 'Load testing: what you can and cannot claim',
      level: 'deep',
      setup: 'The repo has a k6 suite. The interviewer wants to know whether you can turn it into a capacity claim.',
      steps: [
        {
          id: 'aapi-loadtest-1',
          kind: 'open',
          interviewer: 'Tell me about your load testing. What did it show, and what can you actually claim?',
          modelAnswer:
            "I wrote a k6 suite in backend/loadtest. Three concurrent scenarios do create-then-delete on workspaces, projects and tasks. The design point is realism: NUM_USERS accounts are provisioned in setup, and each iteration picks a different user with scenario.iterationInTest modulo NUM_USERS, so it's many users making few calls. Thresholds are failure rate under 5 percent and p95 under 1000 ms on each create.\n\nWhat I can claim is what the README records: clean runs up to 1000 users and about 10,000 requests with no failures, on a laptop. What I can't claim is capacity. It was local, short bursts, modest concurrency, and run-to-run variance was large: p95 55 to 101 ms once and 2.1 to 2.7 seconds another time, which I attribute to laptop resource contention but couldn't prove. It's a functional regression load test, not a benchmark.",
          keyPoints: [
            'Multi-user design via iterationInTest modulo NUM_USERS',
            'Thresholds: failure rate < 5%, create p95 < 1000 ms',
            'Claims limited to what the README records; no capacity numbers',
            'Variance is stated, not hidden',
            '[confirm: which parts of the k6 suite you personally wrote versus generated, and the run dates]',
          ],
        },
        {
          id: 'aapi-loadtest-2',
          kind: 'code-bug',
          bridge: 'The first version of your wrapper script reported zero errors on runs that missed their latency target. Here is a version with the same flaw.',
          interviewer: 'Which line makes the script report the wrong exit status for k6?',
          code: {
            lang: 'bash',
            caption: 'Review exercise modelled on backend/loadtest/run-load-test.sh:65-75, where the repo version uses PIPESTATUS.',
            source: `set +e
k6 run scenarios.js 2>&1 | tee "$LOG_FILE"
K6_EXIT_CODE=$?
set -e
if [ "$K6_EXIT_CODE" -ne 0 ]; then exit 1; fi`,
          },
          bugLines: [3],
          explanation:
            'In a pipeline, $? is the exit status of the last command, here tee, which succeeds even when k6 failed its thresholds. The fix is K6_EXIT_CODE=${PIPESTATUS[0]} (bash) captured immediately after the pipeline. The repo version does exactly that, and also fails on any threshold marked failed.',
          fixedSource: `set +e
k6 run scenarios.js 2>&1 | tee "$LOG_FILE"
K6_EXIT_CODE=\${PIPESTATUS[0]}
set -e
if [ "$K6_EXIT_CODE" -ne 0 ]; then exit 1; fi`,
        },
        {
          id: 'aapi-loadtest-3',
          kind: 'open',
          bridge: 'Do the arithmetic on your own load.',
          interviewer: 'Roughly how much load did that offer, and what would a proper capacity test look like?',
          modelAnswer:
            "Back of envelope, derived not measured: the script defaults to 15, 15 and 25 virtual users, so 55 concurrent workers. Each iteration sleeps one second and makes two requests, so at most about 55 iterations a second, around 110 requests a second at the very most. That is modest. With a pool of 15 connections and 55 in flight, up to about 40 queries could queue, which would show up in pg_pool_waiting_count.\n\nA proper test: a staging environment sized like production, an arrival-rate executor so offered load stays constant instead of shrinking when responses slow down, a stress run to the breaking point, a 30 to 60 minute soak, and scraping /metrics during the run to correlate latency with pool waiting and event-loop lag.",
          keyPoints: [
            '55 VUs x 1 iteration/s x 2 requests = about 110 req/s upper bound',
            '55 in flight vs pool of 15 implies queueing',
            'Open model (arrival rate) avoids coordinated omission',
            'Stress, soak, and metrics correlation',
          ],
        },
        {
          id: 'aapi-loadtest-4',
          kind: 'mcq',
          bridge: 'Why does the executor type matter?',
          interviewer: 'Why prefer an arrival-rate (open model) executor for capacity tests over a fixed number of VUs?',
          options: [
            { text: 'With fixed VUs, slow responses reduce the offered load, hiding overload; an arrival-rate executor keeps sending at the target rate so queueing shows up as latency', why: 'Correct. This is the coordinated-omission problem of closed models.' },
            { text: 'Arrival-rate executors skip setup()', why: 'Setup still runs.' },
            { text: 'Fixed VUs cannot use thresholds', why: 'Thresholds work with any executor.' },
            { text: 'Arrival-rate tests run faster', why: 'Speed is not the point; fidelity under overload is.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Say exactly what the test measured, where it ran, and which claim you refuse to make.',
    },

    // ---------------------------------------------------------------- 21
    {
      id: 'aapi-redis-outage',
      title: 'Curveball: Redis down for five minutes',
      level: 'deep',
      setup: 'Production-shaped scenario, answered from the code and config rather than from an incident.',
      steps: [
        {
          id: 'aapi-redis-outage-1',
          kind: 'open',
          interviewer: 'Redis goes down for five minutes. Walk me through what users experience.',
          modelAnswer:
            "From the code, not from an incident. The global limiter's store throws, and with passOnStoreError false the request fails with a 500 through my error handler, so all API routes fail. Login, refresh and session checks also use Redis. /health still answers but returns 503 DEGRADED. The ALB marks targets unhealthy after about 90 seconds, the ECS container check does the same, and ECS starts replacing tasks, which come up, pass the Postgres probe, fail health again, and cycle. When Redis returns, tasks need a couple of minutes to stabilise.\n\nThe ioredis client reconnects on its own, and maxRetriesPerRequest 3 means commands fail fast rather than queue. I'd fail open on the global limiter, split liveness from readiness, and use a multi-AZ Redis with failover. I haven't run that outage, so it's reasoning.",
          keyPoints: [
            'Limiter fails closed, so all API routes 500 from the start',
            '/health returns 503; ALB and ECS react after about 90 s',
            'Replacement tasks cycle while Redis is down',
            'Hedged as reasoning, not an observed event',
          ],
        },
        {
          id: 'aapi-redis-outage-2',
          kind: 'oneword',
          bridge: 'Quick on the client.',
          interviewer: 'Which ioredis option bounds how many times a command is retried across reconnects before rejecting?',
          accepted: ['maxRetriesPerRequest', 'max retries per request'],
          explanation:
            'maxRetriesPerRequest. AstriX sets 3, so commands reject quickly with an error. Setting it to null makes commands wait indefinitely for the connection, which turns an outage into latency and hanging requests.',
        },
        {
          id: 'aapi-redis-outage-3',
          kind: 'open',
          bridge: 'Now scale the other way: traffic.',
          interviewer: 'What breaks first at 100x traffic?',
          modelAnswer:
            "Reasoning from the code, and I haven't measured anything past a laptop. Per request there are three to five round trips: the limiter hits Redis, authenticate touches Redis and probably Postgres, and each workspace route runs two more queries for membership and role, uncached. First bottleneck is the Postgres pool, 15 per task, then max_connections as I add tasks, and I'd see pg_pool_waiting_count rise. Second is Redis as one node doing several commands per request. Third is bcryptjs on the event loop under login bursts. Fourth is offset pagination and ILIKE with a leading wildcard.\n\nMitigations in order: merge the membership queries and cache role lookups with explicit invalidation, add a connection proxy, move to keyset pagination and trigram indexes, rate-limit at the edge, and compress.",
          keyPoints: [
            'Count round trips per request',
            'Pool, then max_connections, then Redis, then CPU-bound hashing',
            'Mitigations ordered by impact',
            'Explicit about being unmeasured',
          ],
        },
        {
          id: 'aapi-redis-outage-4',
          kind: 'mcq',
          bridge: 'Check the pool arithmetic.',
          interviewer:
            'A pool of 15 connections, and a request holds a connection for about 20 ms per query. By Little\'s law, roughly what request rate per task can the pool sustain at one query per request, and at three sequential queries?',
          options: [
            { text: 'About 750 per second at one query; about 250 per second at three (15 / 0.02 and 15 / 0.06)', why: 'Correct. L = lambda x W, so lambda = L / W. The source guide rounds the multi-query case to roughly 200 per second because real requests also have other overhead.' },
            { text: 'About 15 per second', why: 'That ignores that each connection is reused many times per second.' },
            { text: 'About 300 per second at one query', why: 'That is 15 divided by 0.05, which does not match 20 ms.' },
            { text: 'Unlimited, because Node is non-blocking', why: 'Non-blocking I/O does not remove the pool limit; excess queries queue.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Reason from the code path, count the dependencies each request touches, and label it clearly as reasoning.',
    },

    // ---------------------------------------------------------------- 22
    {
      id: 'aapi-express-choice',
      title: 'Why Express, and what about tracing',
      level: 'core',
      setup: 'Two curveballs: framework choice and distributed tracing.',
      steps: [
        {
          id: 'aapi-express-choice-1',
          kind: 'open',
          interviewer: 'Why Express and not Fastify, NestJS or Hono?',
          modelAnswer:
            "Practical reasons: familiarity, the middleware ecosystem I used, and that this started as an Express port. Fastify has built-in schema validation and serialization and native async handling; NestJS gives structure with more ceremony. For this API throughput isn't the constraint, Postgres round trips are, so framework overhead is noise. I won't quote a benchmark ratio from memory.\n\nWhat I give up on Express 4 is promise-aware error handling, hence asyncHandler, and typed route schemas. The path to Express 5 is short. I wouldn't rewrite now; I'd upgrade to Express 5, extract a validate helper and generate OpenAPI from the Zod schemas, which also fixes my docs gap. One loose end: @types/express is v5 while the runtime is 4.22, which can hide v4-specific behaviour, so I'd align them.",
          keyPoints: [
            'Honest reasons: familiarity, ecosystem, port history',
            'Database dominates latency',
            'No rewrite; upgrade to Express 5 instead',
            'Names the @types/express v5 versus runtime 4.22 mismatch',
          ],
        },
        {
          id: 'aapi-express-choice-2',
          kind: 'open',
          bridge: 'Your docs came up. What is their state?',
          interviewer: 'What is the state of your API documentation?',
          modelAnswer:
            "Partial, honestly. There's swagger-jsdoc and swagger-ui-express mounted at /api/docs outside production, and component schemas in src/docs/schemas. But swagger-jsdoc builds paths from annotation comments in the files listed under apis, and there are none, so the spec has schemas and effectively no operations. The schemas are also stale, still describing Mongo-era underscore-id fields.\n\nWhat actually pins the contract is the contract e2e test, which asserts real responses against Zod schemas. To fix docs I'd derive OpenAPI from the Zod schemas so docs, validation and types come from one source. Zod 4 ships toJSONSchema, which helps, though a library like zod-to-openapi handles the OpenAPI specifics. And I'd publish the spec as a CI artifact instead of serving a UI from the app.",
          keyPoints: [
            'No annotations means no paths in the generated spec',
            'Stale Mongo-era schemas',
            'Contract e2e test is the real source of truth',
            'Generate from Zod; toJSONSchema exists in the installed Zod 4',
          ],
        },
        {
          id: 'aapi-express-choice-3',
          kind: 'open',
          bridge: 'And the third pillar you do not have.',
          interviewer: 'How would you add distributed tracing, and what would it show you that you do not have today?',
          modelAnswer:
            "OpenTelemetry's Node SDK with auto-instrumentation for HTTP, Express, pg and ioredis, exporting OTLP to a collector. Request IDs give me correlation in logs; traces add the time breakdown inside a request, like how long a list call spent in Redis versus the membership queries versus the filtered join. That tells me which query to index.\n\nI'd put the trace ID into pino through a mixin to join logs and traces, honour W3C traceparent from the frontend, and sample. The cost is overhead and a collector to run. In a single service with two datastores it's a nice-to-have; it becomes essential when a second service or a queue appears. Before tracing I'd fix the metrics label bug and add a scrape, because metrics tell me that something's wrong and traces tell me where.",
          keyPoints: [
            'OTel auto-instrumentation for http, express, pg, ioredis',
            'Join logs and traces through the trace ID',
            'Sampling and collector cost',
            'Metrics first, tracing second',
          ],
        },
        {
          id: 'aapi-express-choice-4',
          kind: 'mcq',
          bridge: 'Let me summarise the three pillars.',
          interviewer: 'Which description of the three observability pillars is most accurate?',
          options: [
            { text: 'Metrics alert, traces localise, logs explain', why: 'Correct as a working rule: metrics are cheap pre-aggregated numbers for alerting, traces show where time went across a request, logs carry the detailed per-event story.' },
            { text: 'Logs alert, metrics explain, traces store backups', why: 'Logs are expensive to aggregate and traces are not backups.' },
            { text: 'Traces replace logs and metrics', why: 'They complement each other; none replaces the others.' },
            { text: 'Metrics are best for per-request detail with high cardinality ids', why: 'High-cardinality ids belong in logs and traces, not metric labels.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Pick tools for the bottleneck you have, and be candid about the upgrade path.',
    },

    // ---------------------------------------------------------------- 23
    {
      id: 'aapi-weak-spots',
      title: 'Your weakest parts, and what you would do first',
      level: 'warmup',
      setup: 'The behavioural closer: the interviewer asks what is weak in the API layer.',
      steps: [
        {
          id: 'aapi-weak-spots-1',
          kind: 'open',
          interviewer: 'What are the weakest parts of your API layer?',
          modelAnswer:
            "Ranked by risk. One: Redis is a hard dependency on every request, because the global limiter fails closed and sessions live in Redis. Two: one health endpoint drives both traffic routing and restarts. Three: metrics bugs, an unbounded label on unmatched routes and a drifting in-flight gauge, and nothing scrapes them yet. Four: inconsistent error shapes and 4xx logged at error level. Five: CORS after the body parser. Six: keep-alive timeout below the ALB idle timeout. Seven: Swagger has no paths. Eight: email sends inline with no retry.\n\nFor each the fix is small and I know the order: the availability risks first, the limiter's failure mode and the health split, then metrics fixes, then the error contract as a versioned change.",
          keyPoints: [
            'Rank by risk and name the evidence',
            'Availability issues first',
            'Each has a small, known fix',
            '[confirm: which of these you have already fixed since the guide was written]',
          ],
        },
        {
          id: 'aapi-weak-spots-2',
          kind: 'open',
          bridge: 'Pick one. Defend the choice.',
          interviewer: 'Which would you fix before launch, and how do you know the failure is real?',
          modelAnswer:
            "The Redis coupling plus the health split, because together they turn a minor dependency blip into an outage. Everything else is quality.\n\nHow do I know it's real? I don't, yet. It's reasoned from the code and config. I'd prove it in staging with a chaos test: stop Redis for sixty seconds and watch the error rate, the ALB targets and ECS task replacement. Until I've run it I describe it as a reasoned risk, not an observed incident. That distinction matters, because an interviewer will push on whether I've seen it happen.",
          keyPoints: [
            'Choose by blast radius',
            'Admit it is reasoning until a chaos test proves it',
            'Describe how you would test',
          ],
        },
        {
          id: 'aapi-weak-spots-3',
          kind: 'open',
          bridge: 'Last: what is good about it?',
          interviewer: 'Anything you did well that you would defend?',
          modelAnswer:
            "Five things. Config that refuses to boot with dev defaults in production and reports every problem at once. Log redaction with a test, because leaking bearer tokens into CloudWatch is a real risk. The app and index split, which is why the e2e tests exercise the real middleware chain. Contract tests that caught the id rename after the Mongo to Postgres port, where mocked client tests hadn't. And a load test whose wrapper I fixed after it reported zero errors for runs that had missed their thresholds.\n\nWhat ties them together is that I wrote down the limits. I'd rather tell you the CORS ordering bug myself than have you find it.",
          keyPoints: [
            'Fail-fast production config',
            'Redaction with a test',
            'Testability through the app/index split',
            'Contract tests; honest load-test wrapper',
            '[confirm: examples from your own memory of when each of these paid off]',
          ],
        },
      ],
      takeaway: 'Lead with the weaknesses you already know, ranked, and back each defended choice with a test.',
    },
  ],
}
