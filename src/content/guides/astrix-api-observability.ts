import type { Guide } from '../guide-schema'

// Written against the AstriX repo (backend/src/app.ts, index.ts, middlewares/, utils/) and the official docs
// listed in `sources`. Framework behaviour was checked against Express 5 docs plus the installed Express 4.22.3,
// body-parser 1.20.9, pino-http 11.0.0, prom-client 15.1.3, helmet 8.3.0 and express-rate-limit 8.x in node_modules.
export const guide: Guide = {
  slug: 'astrix-api-observability',
  readingMinutes: 40,
  intro:
    "This chapter covers everything between 'a TCP connection arrives' and 'a service function is called', plus everything that lets you see what the process is doing afterwards. In AstriX that is a single Express 4 process: a chain of middleware, a validation step in every controller, one terminal error handler, JSON logs, Prometheus metrics, a health endpoint and a shutdown routine. You do not need to have built a production API before. We start with what a middleware is and why order matters, then walk the real chain line by line, then the failure modes: what breaks when the body is malformed, when Redis disappears, when a deploy replaces a task, when a scanner floods your metrics. Every code block is taken from the AstriX repository (with its path and line numbers) or is labelled as a sketch. Where the repo has a bug or an older document disagrees with the code, the text says so, because noticing your own flaws is the most credible thing you can do in a review. Framework behaviour is checked against official documentation, and the sources are listed at the end.",
  sections: [
    // ------------------------------------------------------------------ 1
    {
      id: 'orientation',
      title: '1. What the API layer is for',
      blocks: [
        {
          type: 'p',
          text: "A backend has three jobs at its edge. First, turn raw bytes from a socket into a trustworthy, typed request: parse the body, check it, work out who is calling. Second, turn whatever happened inside (a result, a validation failure, a crashed query) into a response the client can act on. Third, leave evidence: logs, numbers and a health signal, so that when something goes wrong at 3 a.m. somebody can tell what.",
        },
        {
          type: 'p',
          text: "AstriX does all three in one Express process. Express is a small framework: it gives you an ordered list of functions, each of which can read the request, write the response, or hand control to the next function. Almost everything in this chapter is a function in that list.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The layering in AstriX. Each box only knows about the one below it. The error handler sits outside the stack and catches whatever any layer throws.',
          source: `HTTP request
   |
   v
[app.ts middleware chain]  helmet -> pino-http -> metrics -> json -> cookies -> cors -> rate limit
   |
   v
[routes/*.ts]       path + verb -> controller (some routes add their own limiter or authenticate)
   |
   v
[controllers/*.ts]  asyncHandler( parse input with Zod -> authorise -> call service -> shape JSON )
   |
   v
[services/*.ts]     business logic, Drizzle queries, Redis
   .
   .  any throw, anywhere above
   v
[errorHandler]      Zod -> 400, AppError -> its own status, anything else -> 500`,
        },
        {
          type: 'p',
          text: "Two entry files make this testable. `backend/src/app.ts` exports `buildApp()`, which only assembles middleware and routes and returns an Express instance. `backend/src/index.ts` owns the process: it checks production config, probes Postgres, calls `listen()` and installs signal handlers. The end-to-end tests use `supertest` against `buildApp()`, so they exercise the real chain without binding a port, registering SIGTERM handlers or calling `process.exit`. A module that both builds and starts the app cannot be imported twice, which is why they are separate.",
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'What this process deliberately does not have',
          text: "No response compression, no `express.urlencoded()` (the API is JSON-only), no liveness/readiness split, no distributed tracing, no validation middleware factory, and no Prometheus server scraping the metrics. Know the absences before you are asked; saying them first reads as awareness, not as a gap.",
        },
      ],
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'vocabulary',
      title: '2. Vocabulary you will need',
      blocks: [
        {
          type: 'terms',
          items: [
            { term: 'Middleware', meaning: "A function (req, res, next) that Express calls in registration order. It can end the response, modify req or res, or call next() to continue." },
            { term: 'Error-handling middleware', meaning: "A middleware declared with four parameters (err, req, res, next). Express skips the normal chain and runs these only after next(err) or a thrown error." },
            { term: 'Proxy hop', meaning: "One intermediary (a load balancer, a CDN) between the browser and your server. Each one appends to the X-Forwarded-For header, which is how you recover the real client address." },
            { term: 'Preflight', meaning: "An OPTIONS request a browser sends before a cross-origin request that is not 'simple' (for example one with an Authorization header), asking the server whether the real request is allowed." },
            { term: 'Schema validation', meaning: "Checking untrusted input against a declared shape and returning a typed, normalised value, or failing. AstriX uses Zod 4." },
            { term: 'Structured logging', meaning: "Writing each log event as one JSON object with named fields, so a log system can filter on fields instead of searching text." },
            { term: 'Redaction', meaning: "Replacing sensitive fields (tokens, cookies) with a placeholder in the logger itself, so no call site can forget." },
            { term: 'Correlation ID', meaning: "An identifier attached to every log line of one request (here req.id from the x-request-id header) so you can reconstruct what happened to it." },
            { term: 'Time series and label', meaning: "In Prometheus every distinct combination of a metric name and label values is a separate time series, stored and queried independently." },
            { term: 'Cardinality', meaning: "The number of distinct label combinations a metric has. It must stay bounded because each one costs memory in the process and in Prometheus." },
            { term: 'Histogram', meaning: "A metric that counts observations into cumulative buckets (for example latency under 0.1 s, under 0.25 s). Quantiles are computed later from the buckets and can be combined across instances." },
            { term: 'Liveness vs readiness', meaning: "Liveness: is the process wedged and in need of a restart. Readiness: should this instance receive traffic right now. A dependency outage affects readiness, not liveness." },
            { term: 'Graceful shutdown', meaning: "On a termination signal, stop taking new work, finish what is in flight, close connections, then exit, so a deploy does not drop requests." },
            { term: 'Fail open / fail closed', meaning: "What a safety control does when it cannot do its job: let traffic through (open) or reject it (closed)." },
          ],
        },
        {
          type: 'p',
          text: "Keep two pairs apart, because interviews mix them up constantly: 401 versus 403 (not authenticated versus not allowed), and metrics versus logs (a metric label must have few distinct values; a log line can carry a unique request ID). Everything later in the chapter is a consequence of one of those two distinctions or of the order in which Express runs your functions.",
        },
      ],
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'express-mechanics',
      title: '3. How Express runs your code (and what changed in Express 5)',
      blocks: [
        {
          type: 'p',
          text: "Express keeps a stack of layers. `app.use(fn)` and `app.get(path, fn)` push a layer; for each request Express walks the stack from the top, runs each layer whose path matches, and advances when that layer calls `next()`. There is no hidden priority: registration order is execution order. That single fact explains most of the interesting bugs in this chapter.",
        },
        {
          type: 'list',
          items: [
            "`next()` continues to the next matching layer.",
            "`next(err)` (any truthy argument other than the strings below) skips every normal layer and jumps to the first error-handling layer after the current position.",
            "`next('route')` skips the remaining handlers of the current route; `next('router')` leaves the current router.",
            "Error handlers are recognised by having four declared parameters. If you delete the unused `next` from `(err, req, res, next)`, Express treats it as a normal middleware and your errors are no longer handled.",
            "Error handlers must be registered after everything they should catch, which is why `errorHandler` is the last `app.use` in `buildApp()`.",
          ],
        },
        {
          type: 'p',
          text: "The Express error-handling guide also says what happens with no custom handler: the built-in handler writes the error (with a stack trace outside production) and uses `err.status` or `err.statusCode` for the status code, falling back to 500 outside the 4xx and 5xx range. And if you call `next(err)` after the response has started streaming, a custom handler must delegate to the default one when `res.headersSent` is true, because you can no longer change the status line.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: "The Express-documented shape of a safe custom error handler. AstriX's handler (section 6) does not have the headersSent guard today; it is a small, correct addition.",
          source: `import type { ErrorRequestHandler } from "express";

export const safeErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).json({ message: "Internal Server Error" });
};`,
        },
        {
          type: 'p',
          text: "Now the part that motivates a helper called `asyncHandler`. In Express 4, a handler that is an `async` function returns a promise, and Express ignores the return value. If that promise rejects, nobody is listening. In Node 15 and later an unhandled rejection raises an uncaught exception by default, so the process dies, and until then the request just hangs. AstriX therefore wraps every controller:",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/middlewares/asyncHandler.middleware.ts:7-21. The await is the whole point: without it the try/catch only sees synchronous throws.',
          source: `type AsyncControllerType = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

export const asyncHandler =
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
          type: 'table',
          caption: 'Express 4 versus 5, only the differences that touch this codebase. Sources: the Express error-handling guide and the Express 5 migration guide.',
          head: ['Topic', 'Express 4 (AstriX runs 4.22.3)', 'Express 5'],
          rows: [
            ['Rejected promise from a handler', 'Ignored by the framework; you need try/catch + next(err) or a wrapper', "Forwarded to next(err) automatically when the handler returns the promise"],
            ['req.body with no parser run', '{} (body-parser sets it)', 'undefined'],
            ['req.query', 'Plain property, writable', 'Getter; assigning to it no longer works'],
            ['Default query parser', "'extended'", "'simple'"],
            ['Wildcard routes', "'/*'", "Must be named: '/*splat'"],
            ['req.param(name)', 'Available (deprecated)', 'Removed'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the Express docs themselves say about async errors',
          text: "The Express 5 error-handling guide states that route handlers and middleware that return a Promise call `next(value)` automatically when they reject or throw. It adds that if the promise is not returned, Express does not know it exists and you must pass `next` as the final catch handler or the rejection is unhandled and can crash the process. That second sentence is exactly the AstriX `await controller(...)` line. Practical consequence: an upgrade is mostly mechanical, but anything that reads `req.body.field` without a guard, or writes to `req.query`, needs a look.",
        },
      ],
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'pipeline',
      title: '4. The pipeline, slot by slot',
      blocks: [
        {
          type: 'p',
          text: "Here is the real order from `backend/src/app.ts`. We go through the slots in order and explain why each is where it is.",
        },
        {
          type: 'table',
          caption: 'Real order from backend/src/app.ts (line numbers from the repo at the time of writing).',
          head: ['#', 'Line', 'Middleware', 'Why here'],
          rows: [
            ['0', '40', "app.set('trust proxy', 1)", 'Setting, not a layer: tells req.ip how to read X-Forwarded-For'],
            ['1', '49', 'helmet()', 'First, so even errors and 429s carry security headers'],
            ['2', '55-64', 'pinoHttp({ logger, genReqId })', 'Early, so everything after has req.log and a request ID'],
            ['3', '70-86', 'inline metrics middleware', 'Wraps the whole request so duration includes later layers'],
            ['4', '95', 'express.json({ limit: "1mb" })', 'Body parsing; explicit limit instead of the 100kb default'],
            ['5', '108', 'cookieParser()', 'Refresh token is an httpOnly cookie'],
            ['6', '120-127', 'cors({...})', 'Allow-list with credentials; answers preflights itself'],
            ['7', '142', 'apiLimiter', 'Redis-backed 300 per 15 min per IP; skips /health'],
            ['8', '151-153', 'swagger UI (non-production)', 'Docs'],
            ['9', '162-182', 'GET /health', 'Probes Postgres and Redis'],
            ['10', '187-197', 'GET /metrics', 'Prometheus scrape target, optional bearer token'],
            ['11', '200-207', 'route mounts', "/api/auth public; the rest behind authenticate"],
            ['12', '214-219', '404 handler', 'Anything unmatched'],
            ['13', '222', 'errorHandler', 'Terminal, four arguments'],
          ],
        },
        {
          type: 'p',
          text: "**trust proxy.** The TCP peer your server sees is the load balancer, not the user. Without help, `req.ip` is the ALB's private address and every user shares one rate-limit bucket. Express's behind-proxies guide defines the numeric form precisely: `req.socket.remoteAddress` is the first hop, and the rest are looked for in `X-Forwarded-For` from right to left, using the address at most n hops away. The `true` form instead takes the left-most entry, which a client can forge unless the last trusted proxy overwrites the header. A hop count of 1 means: trust exactly the one proxy I control, take the address it appended.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what req.ip is under three settings',
          text: "The socket peer is the ALB (10.0.1.5). A hostile client sends `X-Forwarded-For: 9.9.9.9`, and the ALB appends the real address, so Express sees `X-Forwarded-For: 9.9.9.9, 1.2.3.4`. With trust proxy unset, req.ip is 10.0.1.5 and every user shares one bucket. With `true`, req.ip is 9.9.9.9, the forged value, so the attacker picks their own identity. With `1`, the socket (the ALB) is the one trusted hop; reading right to left, the first untrusted address is 1.2.3.4, the real client. Gotcha in this repo: the comment above the setting says CloudFront then ALB, but `infra/modules/cloudfront_s3/main.tf` says the distribution is frontend-only. The real chain is browser to ALB to Express, so 1 is still right for a different reason. If CloudFront ever fronted the API, it would need to be 2.",
        },
        {
          type: 'p',
          text: "**helmet.** `helmet()` with no options. According to the Helmet documentation, version 8 sets 13 things by default: a Content-Security-Policy, Cross-Origin-Opener-Policy `same-origin`, Cross-Origin-Resource-Policy `same-origin`, Origin-Agent-Cluster, Referrer-Policy `no-referrer`, Strict-Transport-Security `max-age=31536000; includeSubDomains`, X-Content-Type-Options `nosniff`, X-DNS-Prefetch-Control `off`, X-Download-Options `noopen`, X-Frame-Options `SAMEORIGIN`, X-Permitted-Cross-Domain-Policies `none`, X-XSS-Protection `0`, and it removes X-Powered-By. For a JSON API the HTML-oriented ones (CSP, frame options) are mostly inert; `nosniff`, HSTS and hiding the framework are the useful ones. It sits first so that every response, including errors and rate-limit rejections from later layers, carries the headers.",
        },
        {
          type: 'p',
          text: "**Body parsing.** `express.json({ limit: '1mb' })` replaces the default limit of 100kb with an explicit one, and `strict: true` (default) means only objects and arrays are accepted at the top level. It parses only when the `Content-Type` matches `application/json`; for anything else it skips, and in Express 4 `req.body` is `{}`, so the controller's Zod parse fails with a readable 400. There is no `urlencoded` parser because no route reads a form body. Be aware that JSON parsing is synchronous on the single JavaScript thread: a 1 MB body costs a few milliseconds of blocking, and a global limit of 1 MB on a login endpoint that needs a few hundred bytes is generous.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/app.ts:110-127. The allow-list comes from a comma-separated env var, so staging and an apex plus www can coexist.',
          source: `const allowedOrigins = config.FRONTEND_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true, // refresh token is a cookie
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);`,
        },
        {
          type: 'p',
          text: "**CORS.** Browsers enforce the same-origin policy: a page may not read a response from another origin unless that server opts in. CORS is that opt-in. The `cors` package reflects the request `Origin` into `Access-Control-Allow-Origin` only when it is in the array; credentials mean the browser may send the cookie, and MDN is explicit that a credentialed response with `Access-Control-Allow-Origin: *` is blocked, so an explicit allow-list is not optional here. For non-simple requests (an `Authorization` header qualifies) the browser first sends an `OPTIONS` preflight; the `cors` package answers it itself with a 204 and ends the response (its `preflightContinue` default is false), so preflights never reach the rate limiter below it. CORS is a browser policy, not a server firewall: curl ignores it.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Trace: a malformed JSON body, and why the browser says only "Network Error"',
          text: "Request: `POST /api/auth/login` from `http://localhost:5173` with body `{\"email\": `. Step 1, helmet sets headers. Step 2, pino-http creates req.log and the request ID. Step 3, the metrics layer increments the in-flight gauge. Step 4, `express.json` fails to parse and calls `next(err)` with a `SyntaxError` whose `type` is `entity.parse.failed`. Express now skips cookieParser, cors, the limiter, every route and the 404 handler, and runs `errorHandler`, which returns 400. At no point did the request pass through `cors()`, so the response has no `Access-Control-Allow-Origin`. The browser blocks JavaScript from reading it and reports an opaque network error instead of your tidy 400 message. Fix: register `cors()` above `express.json`; it needs only request headers. The same applies to the 413 path. A failing supertest case (send an allowed Origin and a broken body, assert the header on the 400) pins it.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'The corrected order, a sketch of what app.ts should do (not yet in the repo). cors moves above the parsers; the limiter stays after it so preflights do not spend the budget.',
          source: `app.set("trust proxy", 1);
app.use(helmet());
app.use(pinoHttp({ logger, genReqId }));
app.use(metricsMiddleware);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(apiLimiter);`,
        },
        {
          type: 'p',
          text: "**Authentication per mount.** `app.use('/api/task', authenticate, taskRoutes)` puts `authenticate` in front of every route in that router, so a route added later is protected without anyone remembering. The inverse is `/api/auth`, which mixes public routes (login) and protected ones, so `authenticate` is attached per route there. A side effect: an unauthenticated request to a nonexistent `/api/user/xyz` hits `authenticate` first and gets 401, while `/api/nope` gets 404.",
        },
      ],
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'validation',
      title: '5. Validation at the boundary',
      blocks: [
        {
          type: 'p',
          text: "Everything that arrives from outside is untrusted: body, path parameters, query string, headers. The pattern in AstriX is 'parse, do not just validate'. `schema.parse(input)` returns a typed, normalised value (trimmed lower-case email, numbers coerced from strings, defaults applied) or throws a `ZodError`. Downstream code receives the parsed value, TypeScript types are derived from the schema with `z.infer`, so there is one source of truth, and services trust their types.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/controllers/project.controller.ts:23-39. Four steps in every controller: parse, find the caller, authorise, delegate.',
          source: `export const createProjectController = asyncHandler(
  async (req: Request, res: Response) => {
    const body = createProjectSchema.parse(req.body);
    const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);

    const userId = req.user!.id;
    const { role } = await getMemberRoleInWorkspace(userId, workspaceId);
    roleGuard(role, [Permissions.CREATE_PROJECT]);

    const { project } = await createProjectService(userId, workspaceId, body);

    return res.status(HTTPSTATUS.CREATED).json({
      message: "Project created successfully",
      project,
    });
  }
);`,
        },
        {
          type: 'list',
          items: [
            "Unknown keys are stripped. The Zod documentation says z.object strips unrecognised keys by default, so a body of `{ name: 'Acme', role: 'OWNER' }` reaches the service as `{ name: 'Acme' }` as long as the service uses the parsed value. That is built-in mass-assignment protection. Use `z.strictObject` if you would rather reject extras.",
            "Ids are `z.string().uuid()` so a malformed id is a 400 before Postgres would raise 'invalid input syntax for type uuid' and surface a 500.",
            "Query strings are always strings, so numbers need `z.coerce.number()`, which applies `Number(input)` first.",
            "Repeating a key (status=A&status=B in the query string) makes `req.query.status` an array in Express; `z.string()` rejects it with a 400, which is fine.",
            "Cross-field rules use `.refine` with a `path` so the error points at the right field (`confirmPassword` in the reset schema).",
          ],
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/validation/project.validation.ts:21-24 (duplicated in task.validation.ts:55-58). Coercion plus a cap on page size; pageNumber has no upper bound.',
          source: `export const paginationQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
  pageNumber: z.coerce.number().int().min(1).optional().default(1),
});`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Three real weaknesses in the validators',
          text: "One: `loginSchema` reuses the full password-strength schema (`auth.validation.ts:36-39`), so a weak password returns a 400 before any credential check, which reveals the policy and would lock out legacy users if the policy tightened. Login should check presence only (for example `z.string().min(1).max(128)`). Two: no maximum password length; OWASP's password storage guidance says bcrypt has a 72-byte input limit for most implementations and advises enforcing a maximum accordingly. Three: `dueDate` is checked with `Date.parse`, which accepts many non-ISO strings. Also a version note found while checking the installed Zod 4.6.7: `z.string().email()` and `z.string().uuid()` still work but are marked deprecated in favour of `z.email()` and `z.uuid()`; the Zod docs say `z.uuid()` enforces the RFC variant bits, so test fixtures with hand-made ids can fail.",
        },
        {
          type: 'p',
          text: "The reason for parsing in the controller rather than in a generic `validate(schema)` middleware: each handler needs a mix of body, params and query and uses the typed result immediately; middleware would have to stash parsed data on `req` and lose the types. The cost is repetition. A function (not middleware) returning typed data is the clean next step, and it also avoids a trap in Express 5, where `req.query` is a getter you cannot assign to.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: parsing a task list request',
          text: "Request: `GET /api/task/workspace/<uuid>/all?pageSize=500&status=TODO,DONE&keyword=%25`. The pagination schema coerces pageSize to 500 and then fails `max(100)`, so the controller throws a ZodError with path `pageSize`; the central handler answers 400 `{ message: 'Validation failed', errors: [{ field: 'pageSize', message: ... }], errorCode: 'VALIDATION_ERROR' }`. Change it to `pageSize=50`: `status` is split on commas into `['TODO','DONE']` and checked against the enum, `keyword` of `%` passes (the service binds it as a parameter to ILIKE, so it is not injection, but the `%` wildcard matches everything). Gotcha: Drizzle binds the value, so the wildcard behaviour is a correctness quirk, not a security hole.",
        },
      ],
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'errors',
      title: '6. The error model',
      blocks: [
        {
          type: 'p',
          text: "Services throw typed exceptions that extend `AppError` (a message, an HTTP status and a machine-readable `errorCode`): `NotFoundException` 404, `BadRequestException` 400, `UnauthorizedException` 401, `ForbiddenException` 403, `InternalServerException` 500. Controllers do not catch. `asyncHandler` forwards to one terminal handler that logs, then branches. The benefit is a single place to format and log errors and no HTTP-response code in controllers. The trade-off is that services know HTTP status vocabulary.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/middlewares/errorHandles.middleware.ts:25-73, abridged (optional chaining and the req.log fallback simplified for reading). Note branch order: the SyntaxError check comes first.',
          source: `export const errorHandler: ErrorRequestHandler = (error, req, res, _next): any => {
  const log = req.log || logger;
  log.error({ err: error, path: req.path }, "Request failed");

  if (error instanceof SyntaxError) {
    return res.status(400).json({ message: "Invalid JSON format. Please check your request body." });
  }
  if (error.type === "entity.too.large" || error.status === 413) {
    return res.status(413).json({ message: "Request body is too large." });
  }
  if (error instanceof ZodError) return formatZodError(res, error);
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({ message: error.message, errorCode: error.errorCode });
  }
  return res.status(500).json({
    message: "Internal Server Error",
    error: config.NODE_ENV === "production" ? "Unknown error occurred" : error.message,
  });
};`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Debug walk-through: a server fault that looks like a client error',
          text: "Evidence: the first branch matches any `SyntaxError`. body-parser's own JSON failures are SyntaxErrors with `type: 'entity.parse.failed'`, but so is a `JSON.parse` of a corrupted cached value anywhere in a service. Hypothesis: a bad cache entry returns 400 'Invalid JSON format' to a user who sent a perfectly good body, and because the status is 400, no 5xx alert fires. Test: stub a service to throw `new SyntaxError('x')`, call the route, expect 500; it fails today. Fix: narrow the branch to `error.type === 'entity.parse.failed'`. Keep the test so the branch cannot widen again. Second finding in the same function: it logs every failure at error level, including Zod 400s and 404s, so an alert on error count would fire on user typos. Log 4xx at warn or info and only 5xx at error.",
        },
        {
          type: 'table',
          caption: 'What a client can actually receive today, from the source guide and the code. Eight shapes for one API is the argument for a single envelope.',
          head: ['Source', 'Status', 'Body'],
          rows: [
            ['AppError', 'per class', '{ message, errorCode }'],
            ['Zod', '400', '{ message, errors[{field,message}], errorCode }'],
            ['Malformed JSON', '400', '{ message }'],
            ['Body too large', '413', '{ message }'],
            ['Unmatched route', '404', '{ error: "Not Found", message }'],
            ['Per-route rate limit', '429', '{ error }'],
            ['Global rate limit', '429', 'plain text default message'],
            ['Unexpected exception', '500', '{ message, error }'],
          ],
        },
        {
          type: 'p',
          text: "The standards answer is RFC 9457 problem details, media type `application/problem+json`, with the members `type`, `title`, `status`, `detail` and `instance` (it obsoletes RFC 7807). You can add extension members, such as a `fieldErrors` array and the existing `errorCode`. One envelope means one client parser. Changing shapes is a breaking change for the SPA, so it ships as a versioned change with the contract test as the safety net.",
        },
        {
          type: 'p',
          text: "Status semantics worth getting right: 401 means 'I do not know who you are', 403 means 'I know you, you may not do this'. AstriX returns 401 for a user who is not a member of a workspace (`member.service.ts:20-22`), which a client with a global 401-triggers-refresh interceptor will mistake for an expired token. Also a missing workspace returns 404 while an existing one you are not in returns 401, an existence oracle that is low risk with random UUIDs but still the wrong shape; the conservative fix is 404 for both. Duplicates return 400 where 409 is the standard, and create endpoints return 201 except task create (200), none with a `Location` header.",
        },
      ],
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'logging',
      title: '7. Logging: JSON, redaction and request IDs',
      blocks: [
        {
          type: 'p',
          text: "AstriX logs with pino, in structured JSON in every environment, to stdout; the ECS `awslogs` driver ships it to CloudWatch. JSON everywhere means local output matches production, and CloudWatch Logs Insights can filter on fields such as `req.id` or `res.statusCode`. `pino-http` adds one completion line per request, with the serialised request and response, response time and request ID, and a child logger on `req.log` that carries the ID into any code that uses it.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/logger.ts:1-24. createLogger takes an optional destination so a test can capture output.',
          source: `const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];

export const createLogger = (
  destination?: DestinationStream,
  level: Level | LevelWithSilent = config.NODE_ENV === "test" ? "silent" : "info"
): pino.Logger =>
  pino({ level, redact: { paths: REDACT_PATHS, censor: "[Redacted]" } }, destination);

export const logger = createLogger();`,
        },
        {
          type: 'p',
          text: "Why redact at all: pino-http's default serialisers include request and response headers, so without redaction every bearer token and refresh cookie would land in CloudWatch, where anyone with log-read access could replay a session. The pino redaction documentation says paths use bracket notation for hyphenated keys (hence `res.headers[\"set-cookie\"]`), that redaction is built on fast-redact and adds about 2 percent overhead to `JSON.stringify` for paths without wildcards, and that it is an initialisation-time option. Prefer fixed paths over wildcards for that reason. A deny-list fails open: a new sensitive header is logged until somebody adds it, so for high-risk systems an allow-list of logged headers is safer.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'A test that proves redaction, in the style of backend/tests/unit/utils/logger.test.ts (sketch; it works because createLogger accepts a destination).',
          source: `import { Writable } from "node:stream";
import { createLogger } from "../../../src/utils/logger";

it("redacts credentials from logged headers", () => {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });

  const log = createLogger(sink, "info");
  log.info({ req: { headers: { authorization: "Bearer secret", cookie: "refresh_token=abc" } } }, "x");

  expect(lines.join("")).not.toContain("secret");
  expect(lines.join("")).toContain("[Redacted]");
});`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What pino-http does by default (checked in its README and in node_modules)',
          text: "The pino-http README says the fallback request ID is simply an integer counter, and warns that it can be unsuitable for multi-instance apps, which is why AstriX supplies `genReqId`. In `node_modules/pino-http/logger.js` the completion line is logged at `useLevel` (default info) even when the response is 5xx or errored; the error object is attached to the line, but the level stays info unless you pass `customLogLevel`. The README's own example maps 4xx to warn and 5xx to error. So a failing request in AstriX produces two lines sharing the same `req.id`: pino-http's info completion line and the error handler's error line. Also available: `autoLogging.ignore`, which AstriX does not use, so every ALB and ECS `/health` check is logged.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/request-id.ts. A client-supplied ID is reused only if it is short and safe; everything else gets a fresh UUID.',
          source: `import crypto from "crypto";

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const resolveRequestId = (incoming: string | string[] | undefined): string => {
  if (typeof incoming === "string" && SAFE_REQUEST_ID.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
};`,
        },
        {
          type: 'p',
          text: "The ID is echoed as the `x-request-id` response header so a user can quote it in a bug report. Two limits to know. A client-controlled value is only a label: two requests can share one, so never use it for anything security-relevant. And the browser can neither send it nor read it: `x-request-id` is not in the CORS `allowedHeaders` (a preflight for a custom request header would fail), and not in `exposedHeaders`. MDN's description of `Access-Control-Expose-Headers` is that it adds headers to the allowlist that JavaScript may read; without it, only the safelisted response headers are visible. The fix is one option: `exposedHeaders: ['x-request-id']`.",
        },
      ],
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'metrics',
      title: '8. Metrics with Prometheus',
      blocks: [
        {
          type: 'p',
          text: "Logs are events; metrics are numbers sampled over time. Prometheus works by pulling: a server scrapes `GET /metrics` on a schedule and stores each distinct metric-plus-labels combination as a time series. AstriX uses `prom-client` on a dedicated `Registry` (not the global one, so tests can import the app repeatedly without 'already registered' errors) with default process metrics plus a few of its own.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/metrics.ts:1-49, abridged. collect() runs at scrape time, so pool counts are read on demand.',
          source: `export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

export const httpRequestsInFlight = new client.Gauge({
  name: "http_requests_in_flight",
  help: "Number of HTTP requests currently being processed",
  registers: [registry],
});

new client.Gauge({
  name: "pg_pool_waiting_count",
  help: "Number of queued requests waiting for a Postgres client",
  collect() {
    this.set(pool.waitingCount);
  },
  registers: [registry],
});`,
        },
        {
          type: 'p',
          text: "Histogram versus summary. The Prometheus histograms-and-summaries guide says that with histograms, aggregation across instances is 'perfectly possible' with `histogram_quantile()`, while aggregating precomputed summary quantiles 'rarely makes sense'. AstriX runs several ECS tasks, so a histogram is the right type. The cost is that quantile accuracy depends on your bucket layout: you control the error in the dimension of the observed value, so buckets must bracket the numbers you care about. These run from 10 ms to 10 s and include 1 s, the p95 threshold used in the load test.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: computing p95 from buckets',
          text: "Suppose over the last window the cumulative bucket counts for one route are: le=0.1 is 700, le=0.25 is 900, le=0.5 is 980, le=1 is 1000, so there are 1000 requests. The 95th percentile is rank 950. It falls in the (0.25, 0.5] bucket, which holds 980 minus 900 = 80 observations; rank 950 is 50 into it. Prometheus interpolates linearly: 0.25 + (50 / 80) x (0.5 - 0.25) = 0.25 + 0.625 x 0.25 = 0.40625, so p95 is about 0.41 s. The estimate cannot be better than the bucket width: the true value is anywhere between 0.25 and 0.5. This is why you add buckets near your SLO boundary. Because the buckets are counters, you can sum them across three tasks first and then compute the quantile, which a summary cannot do.",
        },
        {
          type: 'p',
          text: "Cardinality is the other thing to understand from first principles. Each distinct label set is its own series, and a histogram multiplies it by its buckets (10 here, plus the +Inf bucket, plus `_sum` and `_count`, so 13 series per label set). Prometheus' instrumentation guidance suggests keeping most metrics below a cardinality of about 10 and treating anything that could exceed 100 with suspicion, because each series costs RAM, CPU, disk and network. The middleware labels the histogram with `route`, and a comment claims the label is the matched pattern so cardinality stays bounded. Look at the code and find where that fails.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/app.ts:66-86, abridged. Two bugs live here: the finish event and the raw-path fallback.',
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
        {
          type: 'callout',
          tone: 'warning',
          title: 'Debug walk-through, part 1: the gauge that only goes up',
          text: "Symptom: `http_requests_in_flight` never returns to its baseline. Hypothesis: `finish` does not fire for requests the client abandons. Evidence: the Node docs say `finish` is emitted when the response has been handed to the OS, while `close` is emitted when the response completes or the connection is terminated prematurely. I confirmed it with a Node 20 script that destroys the client socket mid-response: the aborted request logged only `close`; a normal request logged `finish` then `close`. So `inc()` ran and `dec()` never does for aborted requests, and the histogram never sees them either (survivorship bias in latency). Fix: listen for `close`. Test: abort a request with supertest or a raw socket and assert the gauge returns to its starting value.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Debug walk-through, part 2: the label that grows forever',
          text: "Symptom: Prometheus memory climbs after a scanner visits. Evidence: for a 404 (and for a 429 from the global limiter, which runs before routing) `req.route` is undefined, so the label falls back to `req.path`, the literal URL. Arithmetic (illustrative): a scanner tries 5,000 distinct paths, all GET and 404. That is 5,000 new label sets, each 13 series, so 65,000 new series, versus about 1,500 for the whole real API (say 40 routes times 3 status codes times 13). The 429 case is worse because it can contain a real id, for example `/api/workspace/<uuid>`. Fix: use a constant such as 'unmatched' for the fallback. Test: request `/api/does-not-exist-123`, read `registry.metrics()` and assert that string is absent.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'The corrected middleware, a sketch. close fires in both the normal and aborted case; the fallback label is a constant.',
          source: `app.use((req: Request, res: Response, next) => {
  httpRequestsInFlight.inc();
  const endTimer = httpRequestDuration.startTimer({ method: req.method });

  res.on("close", () => {
    httpRequestsInFlight.dec();
    let route = "unmatched";
    if (req.route) {
      route = req.baseUrl + req.route.path;
    }
    endTimer({ route, status_code: res.statusCode });
  });

  next();
});`,
        },
        {
          type: 'p',
          text: "The `/metrics` route itself sits outside `BASE_PATH` and outside `authenticate`, because a scraper has no JWT. In production it is guarded by a shared bearer secret, `METRICS_AUTH_TOKEN`, which the production config check makes mandatory. Known limits: the comparison is `!==` rather than `crypto.timingSafeEqual`, the endpoint is reachable on the public ALB behind only that token, and no Prometheus server or dashboard exists in the repo, so the metrics are exposed but unconsumed. Do not describe them as monitoring in production.",
        },
        {
          type: 'p',
          text: "For alerting, start with `pg_pool_waiting_count` above zero for a sustained period: it is the leading indicator, because queries queue for a connection before latency visibly rises. Then the 5xx ratio from `status_code`, p95 and p99 by route, event-loop lag (`nodejs_eventloop_lag_seconds` in prom-client's default set) for CPU starvation, and heap trend. That is the RED method (rate, errors, duration) for requests and USE (utilisation, saturation, errors) for the pool and CPU. Today the only alarms in the repo are on the ALB (5xx rate and unhealthy hosts).",
        },
      ],
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'health-shutdown',
      title: '9. Health checks, shutdown and deploys',
      blocks: [
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/app.ts:162-182. A deep check: real queries, answered in parallel, never throws.',
          source: `app.get("/health", async (req: Request, res: Response) => {
  const [pgOk, redisOk] = await Promise.all([
    db.execute(sql\`SELECT 1\`).then(() => true).catch(() => false),
    redis.ping().then(() => true).catch(() => false),
  ]);

  const healthy = pgOk && redisOk;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "OK" : "DEGRADED",
    postgres: pgOk ? "connected" : "disconnected",
    redis: redisOk ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});`,
        },
        {
          type: 'p',
          text: "Two systems call this endpoint. The ALB target-group check (interval 30 s, timeout 5 s, healthy threshold 2, unhealthy threshold 3, matcher 200-299) decides whether the load balancer routes to that task. The ECS container health check, configured in the task definition, runs a BusyBox `wget --spider` inside the container (alpine has no curl): interval 30, timeout 5, retries 3, start period 60. The ECS task-definition reference gives those defaults (interval 30 s, timeout 5 s, 3 retries, start period disabled unless set).",
        },
        {
          type: 'p',
          text: "The design problem is conflation. The Kubernetes probe documentation defines the two roles: liveness probes decide when to restart a container, for example to catch a deadlock; readiness probes decide when a container may receive traffic, and a failed one removes the pod from Service endpoints. It also warns that incorrect liveness probes can cause cascading failures. A dependency check belongs in readiness. In AstriX the same endpoint with dependencies drives the container check, which can restart tasks. If Redis blips, three failed checks mark containers unhealthy and ECS replaces tasks, which then fail again because Redis is still down: a dependency outage becomes a restart loop that also hammers the recovering dependency. (ECS terminology differs from Kubernetes, but the failure logic is the same.)",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'The split, a sketch (not in the repo). /livez proves only that the process answers; /readyz probes dependencies with a time bound.',
          source: `app.get("/livez", (_req, res) => {
  res.status(200).json({ status: "OK" });
});

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);

app.get("/readyz", async (_req, res) => {
  const [pgOk, redisOk] = await Promise.all([
    withTimeout(db.execute(sql\`SELECT 1\`), 1000).then(() => true, () => false),
    withTimeout(redis.ping(), 1000).then(() => true, () => false),
  ]);
  res.status(pgOk && redisOk ? 200 : 503).json({ postgres: pgOk, redis: redisOk });
});`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: how long until traffic stops when Redis dies',
          text: "ALB: unhealthy threshold 3 at a 30-second interval means 3 x 30 = 90 seconds until a target is marked unhealthy; with a 10-second interval it would be about 30 seconds, at triple the probe traffic. ECS container check: 3 retries at 30 seconds, so about 90 seconds before the container is marked unhealthy, after which ECS starts a replacement (check your own service events to see the exact behaviour). But notice the order: the global rate limiter fails closed (section 10), so API requests return 500 from the first second, long before either health system reacts. Health design makes recovery worse; the limiter is what causes the outage.",
        },
        {
          type: 'p',
          text: "Shutdown. When ECS stops a task, the container receives SIGTERM, and after the stop timeout (30 seconds by default on Fargate, configurable up to 120, per the task-definition reference) a SIGKILL. AstriX's handler calls `server.close()`, waits for in-flight requests, closes the Postgres pool and Redis, and exits; a 10-second watchdog timer forces exit 1 if something hangs.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/index.ts:39-70, abridged. unref() means the timer alone does not keep the process alive.',
          source: `const shutdown = (signal: string) => {
  logger.info(\`\${signal} received, shutting down gracefully\`);

  server.close(async (closeError) => {
    try {
      await pool.end();
      redis.disconnect();
    } catch (err) {
      logger.error({ err }, "Error while closing Postgres/Redis connections");
    }
    process.exit(closeError ? 1 : 0);
  });

  setTimeout(() => {
    logger.error("Graceful shutdown timed out, forcing exit");
    process.exit(1);
  }, 10_000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));`,
        },
        {
          type: 'list',
          items: [
            "Node 19 and later: per the Node http docs, `server.close()` also closes connections that are idle (not sending a request or waiting for a response), so keep-alive sockets do not block shutdown. `closeAllConnections()` is the forceful option, recommended after `close`.",
            "Exec-form `CMD [\"node\", \"dist/index.js\"]` makes Node PID 1, so it receives SIGTERM directly; shell form would put `/bin/sh` at PID 1, which may not forward it.",
            "No pre-close delay: SIGTERM arrives right away but the ALB deregistration delay is 30 seconds, so a few requests routed in that window can hit a closed listener and surface as 502. The usual fix is fail readiness first, sleep a few seconds, then close.",
            "No re-entrancy guard: SIGINT then SIGTERM runs `shutdown` twice (harmless but untidy). `redis.disconnect()` drops pending commands; `quit()` flushes them.",
            "No `unhandledRejection` or `uncaughtException` handler, so such errors kill the process with a default stack print instead of a structured pino line; the usual pattern is log then exit.",
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Keep-alive timeouts: what the Node and AWS docs say',
          text: "Node's HTTP docs list `server.keepAliveTimeout` default as 5000 ms, `headersTimeout` default as the lesser of `requestTimeout` and 60000 ms, and `requestTimeout` as 300000 ms. AWS's ALB documentation says the default connection idle timeout is 60 seconds and recommends configuring the application's idle timeout to be larger than the load balancer's, because otherwise if the app closes the connection ungracefully the load balancer may send a request on a closing connection and return a 502 to the client. AstriX sets neither value. The conventional response is `server.keepAliveTimeout = 65_000` and a `headersTimeout` slightly above. Treat it as a plausible source of sporadic 502s, not a proven one: confirm with ALB access logs before claiming it happens.",
        },
      ],
    },

    // ------------------------------------------------------------------ 10
    {
      id: 'ratelimit-redis',
      title: '10. Rate limiting, Redis, and what a load test can tell you',
      blocks: [
        {
          type: 'p',
          text: "Rate limiting caps how many requests one identity can make in a time window. AstriX uses `express-rate-limit` with `rate-limit-redis` so counters are shared across ECS tasks and survive restarts; the default in-memory store would multiply the limit by the number of tasks and reset on every deploy. The key is `ratelimit:<name>:<ip>` and the window is a fixed 15 minutes.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/rate-limiter.ts:12-30. Options are spread before the store, so per-limiter options like skip and message flow through.',
          source: `export const createRateLimiter = (
  name: string,
  options: Partial<Options>
): RateLimitRequestHandler =>
  rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
    store: new RedisStore({
      sendCommand: (...args: string[]) =>
        redis.call(...(args as [string, ...string[]])) as Promise<string | number | Array<string>>,
      prefix: \`ratelimit:\${name}:\`,
    }),
  });`,
        },
        {
          type: 'table',
          caption: 'The limiter stack. Both the global limiter and the route limiter must pass on auth endpoints.',
          head: ['Limiter (Redis prefix)', 'Max per 15 min per IP', 'Applies to'],
          rows: [
            ['ratelimit:api:', '300 (env)', 'everything except /health'],
            ['ratelimit:auth:', '5 (env), failures only', '/auth/register and /auth/login'],
            ['ratelimit:refresh:', '30', '/auth/refresh'],
            ['ratelimit:password-reset:', '5', '/auth/forgot-password and /auth/reset-password (one shared bucket)'],
            ['ratelimit:oauth:', '20', '/auth/google and callback'],
            ['ratelimit:email-verification:', '5', 'verify-email and resend-verification'],
            ['ratelimit:change-password:', '10', '/auth/change-password'],
            ['ratelimit:delete-account:', '5', 'DELETE /user/current'],
          ],
        },
        {
          type: 'p',
          text: "Details the docs confirm: `standardHeaders: true` is treated as the draft-6 header set; `skipSuccessfulRequests` counts a request first and uncounts it if `requestWasSuccessful` returns true, whose default is a status below 400; and the default key generator applies an IPv6 subnet mask (`ipv6Subnet`, default 56) so a user cannot dodge limits by cycling addresses in their range. Consequence of `skipSuccessfulRequests` on login: only failures burn the budget, which is friendly to real users, but login and register share a bucket and an attacker holding valid credentials is not throttled. And it is IP-only: shared NATs share a bucket, a botnet bypasses it, and there is no per-account lockout.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the fixed-window edge burst',
          text: "Limit 300 per 15 minutes, fixed windows. A client sends 300 requests in the last second of one window (all accepted, the counter reaches 300), the window resets, and it sends 300 more in the first second of the next (all accepted again). In about 2 seconds the server accepted 600, twice the nominal limit. A sliding-window counter or a token bucket avoids it. For login at 5 per 15 minutes the burst is not interesting; for the global limiter it is a known, accepted imprecision.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the express-rate-limit docs say about store failures',
          text: "The `passOnStoreError` option defaults to false: if the store fails, the limiter fails closed, passing the error to Express's error handler. Setting it to true fails open: requests pass unlimited and the error is logged. I checked the installed package: its defaults object sets `passOnStoreError: false`. In AstriX the limiter is global, so a Redis outage becomes a 500 on every API route except `/health`, `/metrics` and docs. A sensible split is open for the global limiter (a cache outage should not be a total outage) and closed for auth limiters (losing brute-force protection when the system is degraded is worse). Test it with a stub store whose increment throws.",
        },
        {
          type: 'p',
          text: "Connection budgets are arithmetic. Each task has a `pg` pool of at most 15 connections (`PG_MAX_POOL_SIZE`). With 4 tasks that is 60 connections, which must stay below Postgres `max_connections` minus headroom for migrations and admin sessions. Little's law gives a request ceiling per task: concurrency L equals arrival rate lambda times time in system W, so lambda = L / W. If each query holds a connection for 20 ms, the pool of 15 can sustain about 15 / 0.02 = 750 requests per second at one query per request. Real requests make three sequential queries (membership, role, the work), so 15 / 0.06 = 250 per second, and real overhead pushes it nearer 200. Past that, requests queue, visible as `pg_pool_waiting_count` rising, with latency growing linearly with queue length. Adding more tasks only helps until the database itself saturates.",
        },
      ],
    },

    // ------------------------------------------------------------------ 11
    {
      id: 'loadtest-checklist',
      title: '11. Load testing honestly, and a checklist for shipping an API like this',
      blocks: [
        {
          type: 'p',
          text: "The repo has a k6 suite in `backend/loadtest`: three concurrent scenarios (workspace, project, task) each create then delete a resource, with `shared-iterations` executors and thresholds of failure rate under 5 percent and p95 under 1000 ms on each create. Its best design point is realism. `setup()` provisions `NUM_USERS` accounts, and each iteration picks a user with `scenario.iterationInTest % NUM_USERS`, so the load is many users making few calls. Fixtures are persistent find-or-create because k6 does not run `teardown()` if `setup()` throws.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The shape of backend/loadtest/run-load-test.sh:65-75. In a pipeline the plain exit status belongs to tee, so PIPESTATUS is how you get k6 real exit code.',
          source: `set +e
k6 run scenarios.js 2>&1 | tee "$LOG_FILE"
K6_EXIT_CODE=\${PIPESTATUS[0]}
set -e

if [ "$K6_EXIT_CODE" -ne 0 ]; then
  echo "k6 exited non-zero (threshold failure or error)"
  exit 1
fi`,
        },
        {
          type: 'p',
          text: "The README records the first version of that script reported zero errors on two runs that had missed their p95 target by about 2x, because it grepped only for the error lines the scenario code prints; the fix was to also fail on any threshold marked failed and to capture k6's own exit code. That is a good story about trusting a green check without reading what it checks.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: how much load did the suite offer',
          text: "Defaults are 15, 15 and 25 virtual users, so 55 concurrent workers. Each iteration makes two requests (create, delete) and sleeps 1 second, so at most 55 iterations per second, or about 110 requests per second. That is modest. Against a pool of 15 connections, 55 requests in flight can queue about 40, so `pg_pool_waiting_count` would rise, yet p95 can still look fine because each query releases its connection between statements. The README's own recorded outcomes: clean runs up to 1000 users and about 10,000 requests with zero failures on a laptop, but p95 on the same 700-user configuration was 2.1-2.7 s once and 55-101 ms another time, attributed to laptop contention and not proven. Defensible claim: a functional regression load test. Indefensible claim: any capacity number.",
        },
        {
          type: 'p',
          text: "What a capacity test would need: staging sized like production, an arrival-rate executor (open model) so offered load stays constant when responses slow, a stress run to the breaking point, a 30 to 60 minute soak, and scraping `/metrics` during the run to correlate latency with pool waiting and event-loop lag. In a closed model with fixed virtual users, slow responses reduce the offered load and hide overload (often called coordinated omission). Also remember that one k6 machine is one IP, so IP-keyed limiters see a single client: both limiter env vars must be raised for the run, and the limiters themselves need a separate test (the repo has a script asserting 200, 200, 200, 429, 429 against real Redis).",
        },
        {
          type: 'list',
          items: [
            "Order: trust proxy, helmet, logging, metrics, cors, body parsers, limiter, routes, 404, error handler. Test that a parse failure still carries CORS headers.",
            "trust proxy is a hop count matching the real topology; add a test on req.ip with a two-entry X-Forwarded-For.",
            "Every controller parses body, params and query; logins check presence only; passwords have a maximum length.",
            "One error envelope (RFC 9457), 4xx logged below error, 409 for conflicts, 403 versus 404 chosen deliberately.",
            "Redaction at the logger with a test; an allow-list of headers if the data is sensitive; `/health` excluded from request logs.",
            "Metrics: unmatched routes use a constant label; in-flight uses close; someone actually scrapes it and an alert exists on pool waiting.",
            "Split /livez and /readyz; probes have timeouts; a pre-close delay; stopTimeout and the watchdog set deliberately; keepAliveTimeout above the ALB idle timeout.",
            "Each limiter chooses fail open or closed on purpose, and both choices have a test.",
            "Config: one typed schema, production-required keys and placeholders checked, every problem reported at once.",
            "Load claims limited to what was measured and where it ran.",
          ],
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'If you only remember five things',
          text: "One: in Express, registration order is behaviour, and an error that skips a layer skips its headers. Two: Express 4 does not await handlers, so rejected promises need a wrapper; Express 5 forwards them. Three: label cardinality and the close-versus-finish event are where home-made metrics go wrong. Four: liveness asks about the process, readiness about its dependencies, and mixing them turns an outage into a restart storm. Five: say what you measured and where; reasoned risks are fine if you label them as reasoning.",
        },
      ],
    },
  ],
  sources: [
    {
      title: 'Express: Error handling',
      url: 'https://expressjs.com/en/guide/error-handling.html',
      note: 'Four-argument handlers, default error handler behaviour, headersSent delegation, promise rejections forwarded in Express 5.',
    },
    {
      title: 'Express: Migrating to Express 5',
      url: 'https://expressjs.com/en/guide/migrating-5.html',
      note: 'req.body undefined when unparsed, req.query getter, wildcard syntax, req.param removed, rejected promises forwarded.',
    },
    {
      title: 'Express: Behind proxies',
      url: 'https://expressjs.com/en/guide/behind-proxies.html',
      note: 'Meaning of the numeric trust proxy setting, true taking the left-most X-Forwarded-For entry, and the spoofing warning.',
    },
    {
      title: 'Node.js v20 HTTP documentation',
      url: 'https://nodejs.org/docs/latest-v20.x/api/http.html',
      note: 'server.close and idle connections (v19+), keepAliveTimeout, headersTimeout and requestTimeout defaults, ServerResponse finish and close events.',
    },
    {
      title: 'pino-http README',
      url: 'https://github.com/pinojs/pino-http',
      note: 'genReqId fallback counter, customLogLevel, useLevel default, autoLogging ignore. Cross-checked in node_modules/pino-http/logger.js.',
    },
    {
      title: 'pino: Redaction',
      url: 'https://github.com/pinojs/pino/blob/main/docs/redaction.md',
      note: 'Redaction path syntax, bracket notation for hyphenated keys, censor option, fast-redact overhead.',
    },
    {
      title: 'Prometheus: Instrumentation best practices',
      url: 'https://prometheus.io/docs/practices/instrumentation/',
      note: 'Label cardinality guidance and the in-progress requests gauge.',
    },
    {
      title: 'Prometheus: Histograms and summaries',
      url: 'https://prometheus.io/docs/practices/histograms/',
      note: 'Why histograms aggregate across instances and summaries do not; bucket choice and error.',
    },
    {
      title: 'prom-client README',
      url: 'https://github.com/siimon/prom-client',
      note: 'Custom registries, collectDefaultMetrics with register, gauge collect callbacks, registry.metrics().',
    },
    {
      title: 'Helmet documentation',
      url: 'http://helmet.js.org/',
      note: 'The default headers set by helmet().',
    },
    {
      title: 'expressjs/cors README',
      url: 'https://github.com/expressjs/cors',
      note: 'origin arrays, credentials, preflightContinue, optionsSuccessStatus 204, maxAge, exposedHeaders.',
    },
    {
      title: 'MDN: Cross-Origin Resource Sharing',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS',
      note: 'Wildcard with credentials is blocked, preflight conditions, Access-Control-Expose-Headers, Max-Age default, Vary: Origin.',
    },
    {
      title: 'express-rate-limit configuration reference',
      url: 'https://express-rate-limit.mintlify.app/reference/configuration',
      note: 'passOnStoreError default false, standardHeaders, skipSuccessfulRequests, ipv6Subnet, requestWasSuccessful.',
    },
    {
      title: 'Zod API reference',
      url: 'https://zod.dev/api',
      note: 'z.object strips unknown keys, z.strictObject, z.coerce.number, z.uuid, refine with path.',
    },
    {
      title: 'RFC 9457: Problem Details for HTTP APIs',
      url: 'https://www.rfc-editor.org/rfc/rfc9457.html',
      note: 'The problem details members and the application/problem+json media type; obsoletes RFC 7807.',
    },
    {
      title: 'Kubernetes: Liveness, readiness and startup probes',
      url: 'https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/',
      note: 'Definitions of liveness and readiness and the warning about cascading failures from bad liveness probes.',
    },
    {
      title: 'AWS: Application Load Balancer attributes (idle timeout)',
      url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html',
      note: 'Default 60 s idle timeout and the recommendation that the application idle timeout be larger.',
    },
    {
      title: 'AWS: ECS task definition parameters (Fargate)',
      url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html',
      note: 'stopTimeout default 30 s and maximum 120 s; container health check interval, timeout, retries and start period.',
    },
    {
      title: 'OWASP Password Storage Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html',
      note: 'bcrypt 72-byte input limit and the advice to enforce a maximum password length.',
    },
  ],
}