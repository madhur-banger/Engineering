import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'api-backend',
  number: 6,
  title: 'API & backend design',
  tier: 'Tier 1 · Foundations',
  emoji: '⚙️',
  blurb: 'REST, auth, async Python and Node, FastAPI, robustness.',
  chains: [
    // ───────────────────────── A. REST basics ─────────────────────────
    {
      id: 'api-rest-basics',
      title: 'Resource modeling and status codes',
      level: 'warmup',
      setup:
        "You're interviewing for a backend role at a SaaS company that sells a multi-tenant task manager. The interviewer wants to see how you shape a public REST API.",
      steps: [
        {
          id: 'api-rest-basics-1',
          kind: 'open',
          interviewer:
            'We are exposing tasks that live inside projects, and customers need to archive a task and assign it to a user. How do you model the resources and endpoints, and which status codes do you return?',
          modelAnswer:
            "I model nouns, not verbs. Projects and tasks are collections, so `POST /projects/{id}/tasks` creates a task and returns **201** with a `Location` header and the representation. `GET /tasks/{id}` reads it, `PATCH /tasks/{id}` changes fields, and `DELETE` returns **204** with no body.\n\nAssignment is just a field, so `PATCH /tasks/{id}` with `assignee_id` covers it. Archiving is a state change, so I would prefer a `status` field, or a sub-resource if archiving has its own lifecycle. If an action really is an operation with side effects, a verb-style sub-resource such as `POST /tasks/{id}/archive` is a pragmatic exception, and I would say so rather than pretend it is pure REST.\n\nFor errors I keep the classes strict. **400** is a malformed request, **401** is not authenticated, **403** is authenticated but not allowed, **404** is not found, **409** is a state conflict such as a duplicate, **422** is well-formed but semantically invalid, and **429** is rate limited. The trade-off is consistency over purity: clients care that the same mistake always produces the same code, and I would document that in the OpenAPI spec.",
          keyPoints: [
            'Resources as nouns, nested only where ownership is real',
            '201 with Location on create, 204 on delete',
            'Distinguishes 401 vs 403 and 400 vs 422 vs 409',
            'Uses PATCH or a status field for state changes, with a pragmatic action sub-resource as the exception',
            'Documents the contract in OpenAPI',
          ],
          code: {
            lang: 'python',
            caption: 'Create returns 201 and a Location header.',
            source: `@router.post("/projects/{project_id}/tasks", status_code=201)
async def create_task(project_id: UUID, body: TaskIn, response: Response, db: Db = Depends(get_db)):
    task = await db.insert_task(project_id, body)
    response.headers["Location"] = f"/tasks/{task.id}"
    return task`,
          },
        },
        {
          id: 'api-rest-basics-2',
          kind: 'oneword',
          bridge: 'Good, the codes are clean. Now a client library question: it needs to decide what is safe to retry automatically.',
          interviewer: 'Which standard HTTP method is neither safe nor idempotent by default?',
          accepted: ['POST'],
          explanation:
            'POST is neither safe (it may change state) nor idempotent (repeating it may create another resource). GET, HEAD and OPTIONS are safe. PUT and DELETE are idempotent: repeating them leaves the server in the same state. PATCH is not guaranteed to be idempotent, it depends on the patch semantics.',
        },
        {
          id: 'api-rest-basics-3',
          kind: 'mcq',
          bridge: 'Right. Now a conflict case that comes up constantly.',
          interviewer:
            'A client creates a project with a slug that must be unique per tenant, and that slug already exists. Which status code is the most accurate?',
          options: [
            {
              text: '400 Bad Request',
              why: 'The request is well-formed and the field is valid in isolation. The problem is the current server state, so 400 loses useful information, though some APIs use it anyway.',
            },
            {
              text: '409 Conflict',
              why: 'The request conflicts with the current state of the resource collection, here a uniqueness constraint. This is the conventional code and clients can handle it specifically.',
            },
            {
              text: '500 Internal Server Error',
              why: 'This happens when a unique-violation exception leaks through unhandled. It tells the client the server is broken and invites pointless retries.',
            },
            {
              text: '404 Not Found',
              why: 'Nothing is missing. 404 would mislead the client into thinking the parent project or route does not exist.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-rest-basics-4',
          kind: 'code-bug',
          bridge: 'Last one. A teammate shipped this and the mobile app is showing blank screens instead of an error. Where is the bug?',
          interviewer: 'Which line is the problem?',
          code: {
            lang: 'python',
            source: `@router.get("/tasks/{task_id}")
async def get_task(task_id: int, db: Db = Depends(get_db)):
    task = await db.fetch_task(task_id)
    if task is None:
        return {"error": "task not found"}
    return task`,
          },
          bugLines: [5],
          explanation:
            'Returning a dict with the default status sends 200 OK for a missing task. Clients, caches and monitoring all read that as success, so error rates look healthy while the app parses an error body as a task. Raise an HTTPException with 404 so the status code carries the meaning.',
          fixedSource: `@router.get("/tasks/{task_id}")
async def get_task(task_id: int, db: Db = Depends(get_db)):
    task = await db.fetch_task(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    return task`,
        },
      ],
      takeaway:
        'Model resources as nouns, make status codes carry the meaning, and know which methods are safe or idempotent because retries depend on it.',
    },

    // ───────────────────────── B. Pagination ─────────────────────────
    {
      id: 'api-pagination',
      title: 'Offset vs cursor pagination',
      level: 'core',
      setup:
        'The merchant list endpoint is slow on page 4,000 and users sometimes see duplicates while scrolling a feed that receives new rows.',
      steps: [
        {
          id: 'api-pagination-1',
          kind: 'open',
          interviewer:
            'Your task list endpoint uses `LIMIT 20 OFFSET n`. It gets slower on deep pages and clients occasionally see the same task twice. Explain why, and what you would change.',
          modelAnswer:
            "With offset, the database still has to walk and discard the first n rows before returning 20, so cost grows linearly with the page number. Deep pages get slow no matter how good the index is.\n\nThe duplicates are a correctness problem. If a row is inserted ahead of the client's position between two requests, everything shifts by one and the last row of page 1 reappears at the top of page 2. Deletes cause skips.\n\nI would move to **keyset (cursor) pagination**. The cursor encodes the sort key of the last row, and the next query says `WHERE (created_at, id) < (:c, :i)`. That seeks straight into a composite index, so each page costs the same and results are stable under inserts. The sort key must be unique, so I add `id` as a tiebreaker.\n\nThe costs are that clients can't jump to page 500 and a total count is expensive, so I would drop it or offer an approximate one. I'd return an opaque base64 cursor so I can change its contents later, fetch `limit + 1` rows to know whether there is a next page, and measure p99 latency on page 1 versus a deep page.",
          keyPoints: [
            'Offset cost grows with depth because skipped rows are still read',
            'Offset gives duplicates or skips when data changes between requests',
            'Keyset pagination uses a unique sort key with a tiebreaker and a matching index',
            'Opaque cursor and fetching limit + 1 to detect next page',
            'Acknowledges lost random access and the cost of total counts',
          ],
          code: {
            lang: 'sql',
            caption: 'Keyset page with a composite index to match.',
            source: `CREATE INDEX idx_tasks_tenant_created_id ON tasks (tenant_id, created_at DESC, id DESC);

SELECT id, title, created_at
FROM tasks
WHERE tenant_id = :tenant
  AND (created_at, id) < (:last_created_at, :last_id)
ORDER BY created_at DESC, id DESC
LIMIT 21;`,
          },
        },
        {
          id: 'api-pagination-2',
          kind: 'code-bug',
          bridge: 'Exactly. A teammate tried to do keyset pagination but still sees missing rows at page boundaries. Look at the query.',
          interviewer: 'Where does this keyset query go wrong?',
          code: {
            lang: 'sql',
            source: `SELECT id, title, created_at
FROM tasks
WHERE tenant_id = :tenant AND created_at < :cursor_created_at
ORDER BY created_at DESC
LIMIT 21;`,
          },
          bugLines: [3],
          explanation:
            'created_at is not unique. When several rows share the timestamp at the page boundary, the strict less-than skips all the remaining ones with that timestamp. The cursor needs the pair (created_at, id), compared as a row value, and the ORDER BY needs the same id tiebreaker so ordering is deterministic.',
          fixedSource: `SELECT id, title, created_at
FROM tasks
WHERE tenant_id = :tenant AND (created_at, id) < (:cursor_created_at, :cursor_id)
ORDER BY created_at DESC, id DESC
LIMIT 21;`,
        },
        {
          id: 'api-pagination-3',
          kind: 'code-fill',
          bridge: 'Good catch. Let us finish the query.',
          interviewer: 'Fill in the comparison operator and the tiebreaker sort direction for a newest-first feed.',
          lang: 'sql',
          template: `SELECT id, created_at FROM tasks
WHERE (created_at, id) ___ (:c, :i)
ORDER BY created_at DESC, id ___
LIMIT 21;`,
          blanks: [['<'], ['DESC']],
          explanation:
            'For newest-first you want rows strictly older than the cursor, so the row comparison uses <. The tiebreaker must sort in the same direction as the primary key, DESC here, otherwise the row-value comparison and the ORDER BY disagree and rows are skipped or repeated.',
        },
      ],
      takeaway:
        'Offset is simple but slow and unstable; keyset pagination needs a unique sort key, a matching index and an opaque cursor.',
    },

    // ───────────────────────── C. Errors, versioning, bulk ─────────────────────────
    {
      id: 'api-errors-versioning',
      title: 'Versioning, error format and bulk operations',
      level: 'core',
      setup:
        'Your public API now has 300 external integrators. The interviewer wants to know how you evolve it without breaking them.',
      steps: [
        {
          id: 'api-errors-versioning-1',
          kind: 'open',
          interviewer:
            'You need to change the shape of the task resource in a way that breaks existing clients. What versioning strategies exist, and which would you pick?',
          modelAnswer:
            "First I try not to break anyone. Adding optional response fields, new endpoints and optional parameters are non-breaking, so I make clients tolerant readers and ship those without a new version.\n\nWhen a real break is needed there are three common strategies. **URL versioning**, `/v2/tasks`, is the most visible and easiest to route, cache and debug. **Header or media-type versioning** keeps URLs stable but is harder to test from a browser and easy to forget in logs. **Date-based versioning** pinned per account, as some payment APIs do, gives fine-grained evolution but needs a transformation layer.\n\nFor a public API with many integrators I would pick URL versioning for major breaks, because it is explicit, and keep the number of live majors very small. The real cost is operating two versions, so I would implement v2 as a thin adapter over shared domain logic.\n\nI'd also publish a deprecation policy, send `Deprecation` and `Sunset` headers, and measure per-version traffic by client so I can email the stragglers before turning v1 off.",
          keyPoints: [
            'Separates non-breaking additive changes from breaking ones',
            'Names URL, header and date-based strategies with trade-offs',
            'Recommends one with a reason',
            'Keeps versions thin over shared logic',
            'Deprecation policy, headers and per-client traffic measurement',
          ],
        },
        {
          id: 'api-errors-versioning-2',
          kind: 'mcq',
          bridge: 'Fine. Which of these would force you into a new major version?',
          interviewer: 'Which change is a breaking change for existing clients?',
          options: [
            {
              text: 'Adding a new optional field to a response body',
              why: 'Well-behaved clients ignore unknown fields, so this is additive and normally non-breaking.',
            },
            {
              text: 'Adding a new optional query parameter to a list endpoint',
              why: 'Existing calls do not send it and behave as before, so this is backward compatible.',
            },
            {
              text: 'Changing the type of the id field from a string to an integer',
              why: 'Clients that parse, store or compare the value as a string will fail or mis-compare. Changing the type of an existing field is a classic breaking change.',
            },
            {
              text: 'Adding a new endpoint under the same version',
              why: 'Nothing existing changes, so this is non-breaking.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'api-errors-versioning-3',
          kind: 'open',
          bridge: 'Now errors. Today each service returns whatever shape its developer felt like.',
          interviewer: 'What error format would you standardize on, and how would you implement it in FastAPI?',
          modelAnswer:
            "I would standardize on **RFC 9457 problem details**, which obsoletes RFC 7807. The response uses the media type `application/problem+json` and has `type`, `title`, `status`, `detail` and `instance`, and I can add extension members like a list of field errors or a stable error code.\n\nThe value is that clients can write one error handler instead of one per service. The `type` URI gives a stable, documented identifier for the error class, so clients branch on that and never parse the human-readable `detail`, which can change.\n\nIn FastAPI I register exception handlers for my domain exceptions, for `HTTPException` and for `RequestValidationError`, all emitting the same shape. I put the request ID in an extension member so support can find the log line, and I make sure unexpected exceptions return a generic 500 problem without a stack trace or internal details.\n\nThe trade-off is a bit of ceremony versus an ad hoc `{error: ...}` dict, but with many integrators the consistency pays off, and I would test it with a contract test so no endpoint drifts.",
          keyPoints: [
            'RFC 9457 problem details with application/problem+json',
            'Core members type, title, status, detail, instance plus extensions',
            'Clients branch on type, not on detail text',
            'One handler for domain, HTTP and validation errors',
            'No internals leaked on 500, request ID included',
          ],
          code: {
            lang: 'python',
            source: `class DomainError(Exception):
    def __init__(self, status: int, type_: str, title: str, detail: str):
        self.status, self.type_, self.title, self.detail = status, type_, title, detail


@app.exception_handler(DomainError)
async def domain_error_handler(request: Request, exc: DomainError):
    return JSONResponse(
        status_code=exc.status,
        media_type="application/problem+json",
        content={
            "type": exc.type_,
            "title": exc.title,
            "status": exc.status,
            "detail": exc.detail,
            "instance": request.url.path,
            "request_id": request.state.request_id,
        },
    )`,
          },
        },
        {
          id: 'api-errors-versioning-4',
          kind: 'code-fill',
          bridge: 'Good. One more detail on the response itself.',
          interviewer: 'Fill in the media type and the member that names the error class.',
          lang: 'python',
          template: `return JSONResponse(
    status_code=409,
    media_type="___",
    content={"___": "https://api.example.com/problems/duplicate-slug", "title": "Duplicate slug", "status": 409},
)`,
          blanks: [['application/problem+json'], ['type']],
          explanation:
            'RFC 9457 defines application/problem+json, and the type member is a URI identifying the problem class. Clients use type to decide what to do, while title and detail are for humans.',
        },
      ],
      takeaway:
        'Avoid breaking changes first, version explicitly when you must, and give every error the same machine-readable shape.',
    },

    // ───────────────────────── D. gRPC and GraphQL ─────────────────────────
    {
      id: 'api-grpc-graphql',
      title: 'REST vs gRPC vs GraphQL',
      level: 'core',
      setup:
        'The company is adding a mobile app and splitting a monolith into services. The interviewer asks you to choose protocols.',
      steps: [
        {
          id: 'api-grpc-graphql-1',
          kind: 'open',
          interviewer:
            'You have two needs: internal service-to-service calls between ten backend services, and one public API feeding a mobile app and a web dashboard that want different slices of the same data. What protocol do you use for each?',
          modelAnswer:
            "For internal calls I would lean on **gRPC**. It gives a strict contract in protobuf, generated clients in every language, efficient binary encoding over HTTP/2 with multiplexing, deadlines that propagate across hops, and streaming when I need it. The costs are that it is harder to debug with curl, browsers need grpc-web or a proxy, and load balancing needs care because long-lived HTTP/2 connections pin to one backend unless the balancer is L7 aware.\n\nFor the public API serving different clients, I would think about **GraphQL**, because mobile and web can each ask for exactly the fields they need, and it avoids over-fetching and endpoint sprawl. The risks are N+1 resolvers, expensive queries from untrusted clients, harder HTTP caching, and per-field authorization.\n\nMy recommendation is gRPC internally and plain REST for the public API by default, and GraphQL only if the client-driven query flexibility is real and I have the discipline to add query cost limits and dataloaders. REST with sparse fields and good OpenAPI tooling is often enough, and much simpler to operate and cache.",
          keyPoints: [
            'gRPC strengths: contract, codegen, HTTP/2, deadlines, streaming',
            'gRPC costs: debugging, browser support, load balancing of long-lived connections',
            'GraphQL strength is client-driven shape; risks are N+1, query cost, caching',
            'Gives a recommendation, not just a list',
          ],
        },
        {
          id: 'api-grpc-graphql-2',
          kind: 'mcq',
          bridge: 'Say we go with GraphQL. The dashboard query is slow.',
          interviewer:
            'A GraphQL query asks for 50 tasks and each task\'s assignee. The database log shows 51 queries. What is happening and what is the standard fix?',
          options: [
            {
              text: 'The schema is too large; split it into several smaller schemas.',
              why: 'Schema size is unrelated to the number of queries one request triggers.',
            },
            {
              text: 'The assignee resolver runs once per task, an N+1 pattern; batch the lookups per request with a DataLoader.',
              why: 'Resolvers run per parent object, so each task loads its assignee separately. A DataLoader collects the ids within a tick and issues one batched query, with a per-request cache.',
            },
            {
              text: 'GraphQL does not support joins; move to REST.',
              why: 'GraphQL does not dictate the storage layer. The same N+1 appears in naive REST handlers too, and batching solves it in either.',
            },
            {
              text: 'Enable HTTP caching on the POST endpoint.',
              why: 'Caching does not remove the per-task resolver calls on a cache miss, and POST responses are not cached by default.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-grpc-graphql-3',
          kind: 'code-bug',
          bridge: 'Right. Here is our DataLoader batch function, and users are seeing the wrong assignee on some tasks.',
          interviewer: 'Which line has the bug?',
          code: {
            lang: 'typescript',
            source: `const userLoader = new DataLoader<string, User>(async (ids) => {
  const rows = await db.users.findMany({ where: { id: { in: [...ids] } } })
  return rows
})`,
          },
          bugLines: [3],
          explanation:
            'A DataLoader batch function must return an array of the same length and in the same order as the keys. The database returns rows in whatever order it likes and omits missing ids, so values get matched to the wrong keys. Build a map by id and return ids.map(...), using an Error or undefined for missing entries.',
          fixedSource: `const userLoader = new DataLoader<string, User>(async (ids) => {
  const rows = await db.users.findMany({ where: { id: { in: [...ids] } } })
  const byId = new Map(rows.map((u) => [u.id, u]))
  return ids.map((id) => byId.get(id) ?? new Error('user not found'))
})`,
        },
      ],
      takeaway:
        'gRPC for strict internal contracts, REST by default for public APIs, GraphQL when client flexibility is real, with batching and cost limits as the price.',
    },

    // ───────────────────────── E. Sessions vs JWT ─────────────────────────
    {
      id: 'api-jwt-sessions',
      title: 'Sessions vs JWT and their pitfalls',
      level: 'core',
      setup:
        'A new product needs login for a web app, a mobile app and a few partner integrations. A security-minded interviewer pushes on your token choices.',
      steps: [
        {
          id: 'api-jwt-sessions-1',
          kind: 'open',
          interviewer:
            'Do you use server-side sessions or JWTs for this product? Be honest about the downsides of whichever you pick.',
          modelAnswer:
            "For a first-party web app, I would default to **server-side sessions** with an opaque ID in an `HttpOnly`, `Secure`, `SameSite` cookie, backed by Redis or the database. Revocation is trivial, I delete the session, and nothing sensitive sits in the client.\n\nJWTs are self-contained and verified without a lookup, which suits service-to-service calls and third-party APIs where I don't want every service hitting a session store. The real pitfalls are these. A signed JWT can't be revoked before it expires unless I add a denylist, which brings back the state I was avoiding. Claims go stale, for example role changes. Misconfigured verification, such as accepting the `none` algorithm or trusting the header's `alg`, allows forgery. And storing them in `localStorage` exposes them to any XSS.\n\nMy recommendation is sessions for the browser, and short-lived access tokens, around ten minutes or so, plus a rotating refresh token for mobile and partners. I'd measure the session store's p99 latency and hit rate, since that is the cost I'm accepting for revocation.",
          keyPoints: [
            'Sessions: easy revocation, state lookup per request',
            'JWT: stateless verification, but no revocation and stale claims',
            'Names alg confusion or none risk',
            'Storage: localStorage is XSS-exposed, HttpOnly cookie is the safer default',
            'Short-lived access token plus refresh token as the compromise',
          ],
        },
        {
          id: 'api-jwt-sessions-2',
          kind: 'mcq',
          bridge: 'You mentioned algorithm confusion. Let me check you really know the attack.',
          interviewer: 'Which description best matches the classic JWT algorithm confusion attack?',
          options: [
            {
              text: 'The attacker brute-forces the HMAC secret offline until it matches the signature.',
              why: 'That is a weak-secret attack. It is real but different, and it is solved with a long random secret, not by pinning algorithms.',
            },
            {
              text: 'The attacker changes the header from RS256 to HS256 and signs with the server\'s public key as the HMAC secret, relying on a verifier that trusts the token\'s alg.',
              why: 'The public key is public, so if the library picks the algorithm from the token, the attacker can produce a valid HMAC signature. The fix is to pin the expected algorithms in the verifier.',
            },
            {
              text: 'The attacker steals the token from the URL query string in server logs.',
              why: 'Token leakage through logs is a separate problem solved by not putting tokens in URLs.',
            },
            {
              text: 'The attacker replays an expired token because the server ignores the exp claim.',
              why: 'Ignoring expiry is a validation bug, not an algorithm confusion attack.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-jwt-sessions-3',
          kind: 'code-bug',
          bridge: 'Exactly. So here is a verifier someone wrote. Find the vulnerability.',
          interviewer: 'Which line is the security bug?',
          code: {
            lang: 'python',
            source: `import jwt

def verify(token: str) -> dict:
    alg = jwt.get_unverified_header(token)["alg"]
    return jwt.decode(token, PUBLIC_KEY, algorithms=[alg], audience="tasks-api")`,
          },
          bugLines: [4, 5],
          explanation:
            'The allowed algorithm comes from the attacker-controlled token header, which defeats the point of an allowlist and enables algorithm confusion. Recent PyJWT versions refuse to use a PEM public key as an HMAC secret, which blunts the classic RS256 to HS256 trick, but the pattern is still wrong and other libraries and older versions are not so forgiving. Pin the algorithms the service expects, for example algorithms=["RS256"], and keep audience and issuer checks.',
          fixedSource: `import jwt

def verify(token: str) -> dict:
    return jwt.decode(token, PUBLIC_KEY, algorithms=["RS256"], audience="tasks-api", issuer=ISSUER)`,
        },
        {
          id: 'api-jwt-sessions-4',
          kind: 'open',
          bridge: 'Good. Now the operational side: a laptop with a refresh token was stolen at 9am.',
          interviewer: 'How do you revoke access quickly, and where should the browser keep tokens?',
          modelAnswer:
            "For the browser I keep tokens out of JavaScript entirely. The access token or session lives in an `HttpOnly`, `Secure`, `SameSite=Lax` or `Strict` cookie, so XSS can't read it. Cookies bring CSRF into play, so I add SameSite plus a CSRF token or an origin check for state-changing requests. `localStorage` is simple but any XSS exfiltrates the token.\n\nFor revocation, I keep access tokens short-lived so the window is small, and I keep refresh tokens server-side as hashed records tied to a device or session. To cut off the stolen laptop I mark that session revoked, and refresh fails at the next rotation. If I need immediate revocation of access tokens, I check a small denylist of token IDs or a per-user `token_version` in a fast store. That reintroduces one lookup, and I accept it for high-risk operations only.\n\nI would measure the time from revoke to last accepted request, which is bounded by the access token's TTL, and alert on refresh-token reuse, since it signals theft.",
          keyPoints: [
            'HttpOnly Secure SameSite cookie over localStorage, with CSRF handling',
            'Short access token TTL bounds the exposure',
            'Refresh tokens stored server-side and revocable per session',
            'Denylist or token_version when immediate revocation is needed',
            'Detect refresh token reuse',
          ],
        },
      ],
      takeaway:
        'Stateless tokens trade revocation for scale; pin algorithms, keep tokens short-lived and out of localStorage, and accept one lookup where you need instant revocation.',
    },

    // ───────────────────────── F. OAuth2 / OIDC ─────────────────────────
    {
      id: 'api-oauth-pkce',
      title: 'OAuth2 authorization code with PKCE and OIDC',
      level: 'deep',
      setup:
        'Your task API needs "Log in with the company SSO" for a single-page app, plus a nightly sync job that calls the API on its own.',
      steps: [
        {
          id: 'api-oauth-pkce-1',
          kind: 'open',
          interviewer:
            'Walk me through the authorization code flow with PKCE for a single-page app. What problem does PKCE solve, and where does OIDC fit in?',
          modelAnswer:
            "The SPA is a public client, so it can't keep a client secret. In the flow, the app generates a random `code_verifier` and sends its hash as the `code_challenge`, with method S256, when it redirects the user to the authorization server. The user logs in there, and the server redirects back with a short-lived authorization code. The app then POSTs that code plus the original `code_verifier` to the token endpoint, and the server checks that the hash matches the earlier challenge before issuing tokens.\n\nPKCE solves **authorization code interception**: if an attacker steals the code from the redirect, for example through a malicious app or browser history, they can't redeem it without the verifier. I also send a `state` value to defend against CSRF on the callback.\n\n**OIDC** is an identity layer on top of OAuth2. OAuth2 alone says what a client may access, while OIDC adds the `openid` scope and an **ID token**, a JWT about the user's authentication, plus a userinfo endpoint. My API should accept the access token, and the app uses the ID token only to know who logged in. I'd use a vetted library and never write this by hand.",
          keyPoints: [
            'Public client cannot hold a secret',
            'code_verifier and S256 code_challenge, verifier sent at token exchange',
            'PKCE defends against stolen authorization codes',
            'state parameter for CSRF protection',
            'OIDC adds ID token and openid scope; API consumes the access token',
          ],
        },
        {
          id: 'api-oauth-pkce-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see the PKCE part in code.',
          interviewer: 'Complete the code that derives the S256 code challenge from the verifier.',
          lang: 'python',
          template: `import base64, hashlib, secrets

verifier = secrets.token_urlsafe(64)
digest = hashlib.___(verifier.encode("ascii")).digest()
challenge = base64.___(digest).rstrip(b"=").decode("ascii")`,
          blanks: [['sha256'], ['urlsafe_b64encode']],
          explanation:
            'The S256 method is BASE64URL(SHA256(verifier)) with padding stripped. A 64-byte token_urlsafe produces a verifier of about 86 characters, within the 43 to 128 character range the spec allows. The plain method exists but should be avoided.',
        },
        {
          id: 'api-oauth-pkce-3',
          kind: 'oneword',
          bridge: 'Now the second need: the nightly sync job with no user present.',
          interviewer: 'Which OAuth2 grant type should a backend job use to call an API as itself, with no user involved?',
          accepted: ['client credentials', 'client_credentials', 'clientcredentials'],
          explanation:
            'The client credentials grant exchanges the service\'s own client ID and secret (or a signed assertion) for an access token. There is no user, so scopes should be minimal and the token short-lived. Prefer workload identity or mTLS over long-lived static secrets where the platform supports it.',
        },
        {
          id: 'api-oauth-pkce-4',
          kind: 'open',
          bridge: 'Last piece. The SPA gets a refresh token, and our security team asks about it.',
          interviewer: 'What is refresh token rotation, and what do you do if an old refresh token is presented again?',
          modelAnswer:
            "Refresh token rotation means every time the client uses a refresh token, the authorization server issues a new access token and a **new refresh token**, and invalidates the old one. A refresh token is therefore single-use.\n\nThe point is theft detection. If an attacker steals a refresh token and uses it, the legitimate client's next refresh presents a token that was already consumed, or the other way around. Either way the server sees an old token being reused, which should never happen in normal operation. At that point I treat the whole **token family** as compromised: revoke every token descended from that original grant and force a fresh login.\n\nThe trade-offs are operational. Rotation needs state, so I store a hash of the current token per family, and I have to handle concurrent refreshes from two tabs or a retry after a network failure, which can look like reuse. A short grace window for the immediately previous token helps. For SPAs, I would also bind refresh tokens to a sender or keep them in a backend-for-frontend so the browser never holds them. I'd alert on reuse events and track their rate.",
          keyPoints: [
            'Each refresh issues a new refresh token and invalidates the old',
            'Reuse of a consumed token signals theft',
            'Revoke the whole token family on reuse',
            'Handles concurrent or retried refreshes with a grace window',
            'Considers a backend-for-frontend or sender binding',
          ],
        },
      ],
      takeaway:
        'PKCE protects public clients from code interception, OIDC adds identity, client credentials serve machines, and rotation with reuse detection contains refresh token theft.',
    },

    // ───────────────────────── G. AuthZ and tenancy ─────────────────────────
    {
      id: 'api-authz-tenancy',
      title: 'RBAC, ABAC and tenant isolation',
      level: 'core',
      setup:
        'Your multi-tenant task API stores every customer\'s data in shared tables. A penetration test report is on the table.',
      steps: [
        {
          id: 'api-authz-tenancy-1',
          kind: 'open',
          interviewer:
            'Admins can do everything, members can edit only tasks they are assigned to, and viewers can only read. Would you use RBAC or ABAC, and where does the check live in the code?',
          modelAnswer:
            "These rules mix both. Roles such as admin, member and viewer are **RBAC**: simple, easy to explain and audit. But \"members can edit only tasks assigned to them\" depends on an attribute of the resource, so that is **ABAC**, a decision based on attributes of the user, the resource and the context. In practice I start with roles for coarse permissions and add attribute rules where roles explode.\n\nPlacement matters more than the model. I enforce authorization in one place, a policy function or dependency that takes the user, the action and the loaded resource, rather than sprinkling `if user.role == ...` through handlers. Every handler calls it, and I write tests for the policy table. For larger systems a policy engine like OPA or Cedar is worth it, but for one service a plain module is easier to reason about.\n\nCritically, tenant scoping is part of authorization: the tenant ID comes from the verified token, never from the request body, and every query filters by it. The cost of centralizing is some boilerplate. I'd measure it by tests that attempt every action as every role, and by logging denied decisions.",
          keyPoints: [
            'Roles for coarse permissions, attributes for ownership-style rules',
            'Central policy function instead of scattered checks',
            'Tenant ID derived from the token, not client input',
            'Tests cover the role by action matrix',
            'Log denials',
          ],
        },
        {
          id: 'api-authz-tenancy-2',
          kind: 'code-bug',
          bridge: 'Your pen tester found an issue in this handler. The user is authenticated, so what is wrong?',
          interviewer: 'Which line has the authorization bug?',
          code: {
            lang: 'python',
            source: `@router.get("/tasks/{task_id}")
async def read_task(task_id: UUID, user: User = Depends(current_user), db: Db = Depends(get_db)):
    return await db.fetchrow("SELECT * FROM tasks WHERE id = $1", task_id)`,
          },
          bugLines: [3],
          explanation:
            'This is broken object-level authorization (often called BOLA or IDOR). The user is authenticated, but the query never ties the task to their tenant, so any logged-in user can read any task by guessing or collecting IDs. Scope the query with the tenant from the verified identity, and return 404 for rows outside it.',
          fixedSource: `@router.get("/tasks/{task_id}")
async def read_task(task_id: UUID, user: User = Depends(current_user), db: Db = Depends(get_db)):
    row = await db.fetchrow("SELECT * FROM tasks WHERE id = $1 AND tenant_id = $2", task_id, user.tenant_id)
    if row is None:
        raise HTTPException(status_code=404)
    return row`,
        },
        {
          id: 'api-authz-tenancy-3',
          kind: 'mcq',
          bridge: 'Right. Switching topics a little: the partner team wants API keys.',
          interviewer: 'How should the API store partner API keys?',
          options: [
            {
              text: 'Encrypt them with a KMS key so support can show them again.',
              why: 'Reversible storage means a database plus KMS compromise reveals every key. Keys should be shown once at creation and never recoverable.',
            },
            {
              text: 'Store a hash of the key, which is a long random value so fast SHA-256 is fine, plus a short non-secret prefix or ID for lookup.',
              why: 'High-entropy random keys cannot be brute-forced from a fast hash, and the prefix lets you find the row in O(1) then compare in constant time. A database leak does not expose usable keys.',
            },
            {
              text: 'Store the plaintext key but restrict the database to the private network.',
              why: 'Network controls do not help against SQL injection, backups, logs or a compromised admin account. Plaintext secrets are a finding in any audit.',
            },
            {
              text: 'Store a bcrypt hash and verify by trying it against every key row.',
              why: 'It is secure but pointless for random keys and far too slow, since every request costs a deliberately expensive hash per row. Slow hashes are for low-entropy passwords.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-authz-tenancy-4',
          kind: 'open',
          bridge: 'Good. Back to tenancy. Developers will forget a tenant filter sooner or later.',
          interviewer: 'How do you make a missing tenant filter not a data breach?',
          modelAnswer:
            "I add defense in depth so one forgotten `WHERE` isn't fatal. In Postgres the strongest option is **row-level security**. Each table has a policy such as `tenant_id = current_setting('app.tenant_id')::uuid`, and each request sets that setting in its transaction, using `SET LOCAL` so it can't leak to another request on a pooled connection. The app connects as a role that doesn't own the tables and so can't bypass RLS.\n\nAbove that, I make the safe path the easy one. Repository methods take a tenant-scoped context, so there is no function that queries without one, and raw SQL is code-reviewed.\n\nI would also add tests. A cross-tenant test suite creates data in tenant A and tries to read, update and delete it as tenant B across every endpoint, expecting 404. In production I'd log and alert on any RLS violation.\n\nThe trade-offs are real: RLS adds per-query overhead and complicates migrations, admin tooling and connection pooling in transaction mode. For very high-value or regulated tenants, a schema or database per tenant gives stronger isolation at higher operational cost.",
          keyPoints: [
            'Row-level security as a backstop',
            'Tenant setting scoped with SET LOCAL per transaction, safe with pooling',
            'App role cannot bypass RLS',
            'Repository API makes unscoped queries impossible',
            'Cross-tenant tests and the schema-per-tenant trade-off',
          ],
          code: {
            lang: 'sql',
            source: `ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tasks
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

-- per request, inside the transaction
SET LOCAL app.tenant_id = '0b9f7c1e-3d2a-4c55-9a47-6f1d2e8b7a10';

-- SET cannot take bind parameters; from app code use the parameterized form
SELECT set_config('app.tenant_id', $1, true);`,
          },
        },
      ],
      takeaway:
        'Centralize authorization, derive tenant from verified identity, and back it with row-level security and cross-tenant tests.',
    },

    // ───────────────────────── H. Python concurrency ─────────────────────────
    {
      id: 'api-python-concurrency',
      title: 'The GIL, asyncio and blocking the loop',
      level: 'core',
      setup:
        'Your FastAPI service has fine median latency, but every few minutes all endpoints freeze together for a second or two.',
      steps: [
        {
          id: 'api-python-concurrency-1',
          kind: 'open',
          interviewer:
            'Explain what the GIL does and does not block, and when you would choose threads, processes or asyncio for a backend service.',
          modelAnswer:
            "The GIL is a lock in CPython that lets only one thread execute Python bytecode at a time. It does **not** block threads doing I/O, because the lock is released while waiting on sockets, files or sleeps, and many C extensions like numpy release it during heavy computation. What it blocks is parallel CPU-bound Python code: four threads crunching pure-Python loops get roughly one core of throughput. The free-threaded build in recent Python versions is still opt-in.\n\nMy rule of thumb. For many concurrent network waits, an HTTP service calling databases and APIs, I use **asyncio**: one thread, cheap tasks, thousands of concurrent connections, but every library must be async-friendly. For blocking libraries I can't replace, **threads** are fine because the I/O releases the GIL. For CPU-bound work such as parsing, image processing or scoring, I use **processes**, via a process pool or separate worker service, accepting serialization and memory costs.\n\nThe recommendation for a web API is async I/O in the request path and CPU work pushed off the event loop. I'd confirm with profiling and by watching CPU per core, because one saturated core means a GIL or loop bottleneck.",
          keyPoints: [
            'GIL: one thread runs bytecode at a time',
            'Released during blocking I/O and in many C extensions',
            'Threads do not parallelize CPU-bound Python',
            'asyncio for many I/O waits, processes for CPU work',
            'Verifies with profiling and per-core CPU',
          ],
        },
        {
          id: 'api-python-concurrency-2',
          kind: 'oneword',
          bridge: 'Good. A quick terminology check.',
          interviewer: 'What is the name of the CPython lock that lets only one thread execute Python bytecode at a time?',
          accepted: ['GIL', 'global interpreter lock'],
          explanation:
            'The Global Interpreter Lock protects CPython\'s internal state, notably reference counting. It simplifies the interpreter but limits CPU parallelism across threads, which is why CPU-bound work uses processes.',
        },
        {
          id: 'api-python-concurrency-3',
          kind: 'code-bug',
          bridge: 'Now the freeze you described. This endpoint is the suspect, so find the line.',
          interviewer: 'Which line stalls every request on the server?',
          code: {
            lang: 'python',
            source: `import requests
from fastapi import FastAPI

app = FastAPI()

@app.get("/rates")
async def rates():
    resp = requests.get("https://rates.example.com/latest", timeout=2)
    return resp.json()`,
          },
          bugLines: [8],
          explanation:
            'requests is synchronous. Inside an async def route it blocks the only event loop thread for the whole call, so every other request on that worker waits. Either use an async client such as httpx.AsyncClient, or declare the route with plain def so FastAPI runs it in a threadpool.',
          fixedSource: `import httpx
from fastapi import FastAPI

app = FastAPI()

@app.get("/rates")
async def rates():
    async with httpx.AsyncClient(timeout=2) as client:
        resp = await client.get("https://rates.example.com/latest")
    return resp.json()`,
        },
        {
          id: 'api-python-concurrency-4',
          kind: 'open',
          bridge: 'Right. Imagine you did not know which endpoint it was.',
          interviewer:
            'How would you find a loop blocker in a running service, for example using a load test, and what are your fix options? Include what FastAPI does with a plain def route.',
          modelAnswer:
            "The symptom is that unrelated endpoints get slow together, and p99 jumps while CPU on that worker is high or one request is long. I'd reproduce under load with k6, hitting a cheap health-like endpoint alongside the suspect ones. If the cheap endpoint's latency spikes whenever the suspect is called, something is blocking the loop.\n\nTo localize it, I turn on asyncio debug mode, which logs callbacks that take longer than `slow_callback_duration`, and I sample with a profiler such as py-spy on the live process, which shows the stack stuck in a synchronous call. I'd also export an event-loop lag metric, by scheduling a short sleep and measuring how late it wakes.\n\nFixes depend on the cause. For blocking I/O, use an async library or a plain `def` route. FastAPI runs `def` routes and dependencies in a **threadpool**, roughly 40 threads by default from AnyIO, so they don't block the loop, though they are bounded and carry thread overhead. For one-off blocking calls inside async code, `asyncio.to_thread`. For CPU work, a process pool or a queue-backed worker. Then I'd re-run the same k6 script to prove the lag is gone.",
          keyPoints: [
            'Symptom: unrelated endpoints slow together',
            'Reproduce with k6 and a cheap probe endpoint',
            'asyncio debug slow callbacks, py-spy, loop lag metric',
            'def routes run in a bounded threadpool',
            'Fix options: async library, to_thread, process pool or queue; re-test',
          ],
          code: {
            lang: 'python',
            caption: 'Loop lag metric: how late does a 100 ms sleep wake up?',
            source: `import asyncio, time

async def monitor_loop_lag(interval: float = 0.1) -> None:
    while True:
        started = time.perf_counter()
        await asyncio.sleep(interval)
        lag = time.perf_counter() - started - interval
        LOOP_LAG_SECONDS.observe(lag)`,
          },
        },
      ],
      takeaway:
        'The GIL limits CPU parallelism, not I/O; never block the event loop, and measure loop lag so you can see it when you do.',
    },

    // ───────────────────────── I. Worker sizing ─────────────────────────
    {
      id: 'api-worker-sizing',
      title: 'Sizing Uvicorn workers and CPU offload',
      level: 'deep',
      setup:
        'The service runs in Kubernetes with 4 vCPU per pod and talks to a Postgres instance with a fixed connection limit.',
      steps: [
        {
          id: 'api-worker-sizing-1',
          kind: 'open',
          interviewer:
            'How do you decide how many Uvicorn or Gunicorn workers to run per pod, and how does that interact with scaling and database connections?',
          modelAnswer:
            "One Uvicorn worker is one process with one event loop, so it can use roughly one core for Python work. For a mostly I/O-bound async service I start around one worker per vCPU, so four on a 4 vCPU pod, and then adjust based on measurements: CPU utilization per core, loop lag and p99 under a k6 load test. CPU-heavy handlers may justify fewer workers per core. Gunicorn as a process manager adds restarts and worker recycling, while plain Uvicorn with `--workers` is simpler.\n\nIn Kubernetes there is a second option: run **one worker per container** and scale with replicas. That gives clearer per-pod metrics, simpler health semantics and better bin-packing, at the cost of more memory duplication and more connections.\n\nConnections are the hidden constraint. Total connections is roughly replicas × workers × pool size, and Postgres processes are expensive. So I size pools small, say five per worker, do the multiplication against `max_connections`, and put PgBouncer in front if autoscaling can multiply it. I'd verify by watching `pg_stat_activity` while scaling up, because an autoscale event that exhausts connections is a classic way to turn load into an outage.",
          keyPoints: [
            'A worker is a process with its own event loop, about one core',
            'Start near one per vCPU and tune with load tests',
            'Alternative: one worker per container, scale by replicas',
            'Connections = replicas x workers x pool size',
            'PgBouncer and small pools; verify with pg_stat_activity',
          ],
        },
        {
          id: 'api-worker-sizing-2',
          kind: 'mcq',
          bridge: 'Makes sense. Let me give you a scenario to size.',
          interviewer:
            'A 2 vCPU pod runs an async service that spends 95% of request time awaiting Postgres and an HTTP API. CPU sits at 30% with one worker, but p99 is poor under load. What is the best next step?',
          options: [
            {
              text: 'Add 16 Uvicorn workers to use more concurrency.',
              why: 'With only 2 vCPUs, many processes just contend for CPU and multiply memory and database connections. Concurrency for I/O comes from the event loop, not from more processes.',
            },
            {
              text: 'Measure first for loop lag and pool or downstream waits, then likely run two workers and check connection pool size.',
              why: 'Low CPU with poor p99 suggests queuing on a pool, a downstream limit or loop blocking. Measuring finds which, and two workers match the cores without exploding connections.',
            },
            {
              text: 'Switch all routes to plain def so the threadpool handles them.',
              why: 'The default threadpool is bounded, around 40 threads, and async I/O already scales better than threads. This usually makes things worse.',
            },
            {
              text: 'Raise the pod\'s CPU limit to 8 vCPU.',
              why: 'CPU is at 30%, so more CPU cannot help; the bottleneck is waiting, not computing.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-worker-sizing-3',
          kind: 'code-fill',
          bridge: 'Good. Now suppose one endpoint does heavy scoring on uploaded text.',
          interviewer: 'Fill in the executor so the CPU-bound call does not block the loop or fight the GIL.',
          lang: 'python',
          template: `process_pool = ProcessPoolExecutor(max_workers=2)

@app.post("/score")
async def score(body: Document):
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(___, score_document, body.text)
    return {"score": result}`,
          blanks: [['process_pool']],
          explanation:
            'A ProcessPoolExecutor runs score_document in a separate process, so it neither blocks the event loop nor competes for the GIL. The arguments and result must be picklable, and there is serialization cost, so it is worth it only for work that takes meaningfully longer than that. A thread pool would unblock the loop but would not parallelize pure-Python CPU work.',
        },
      ],
      takeaway:
        'Size workers by cores and measurement, multiply through to database connections, and move CPU work off the loop into processes.',
    },

    // ───────────────────────── J. Node event loop ─────────────────────────
    {
      id: 'api-node-loop',
      title: 'Node event loop, libuv threadpool and CPU work',
      level: 'core',
      setup:
        'You port one endpoint of the task API to Express to compare it with FastAPI. Under load, login becomes slow for everyone.',
      steps: [
        {
          id: 'api-node-loop-1',
          kind: 'open',
          interviewer:
            'Describe the Node event loop and what actually runs where: main thread, libuv threadpool, the kernel. Then say what blocks it.',
          modelAnswer:
            "JavaScript runs on a single main thread driven by the libuv event loop. Each iteration goes through phases: **timers** for setTimeout and setInterval, pending callbacks, the **poll** phase where I/O callbacks run and the loop waits for new events, **check** for setImmediate, and close callbacks. Between callbacks, `process.nextTick` and promise microtasks are drained, so a runaway microtask chain can starve I/O.\n\nNetwork I/O uses the OS's non-blocking mechanisms, epoll or kqueue, so thousands of sockets cost no threads. But some operations have no good async OS API, so libuv runs them on its **threadpool**, which has 4 threads by default and is tunable with `UV_THREADPOOL_SIZE`. That covers file system calls, `dns.lookup`, and CPU-heavy crypto such as `pbkdf2`, `scrypt` and zlib.\n\nWhat blocks the loop is any synchronous work on the main thread: big `JSON.parse`, sync crypto, regex with catastrophic backtracking, long loops. While it runs, no other request is served.\n\nFixes: use the async variants, break up work, offload CPU to **worker threads**, and run one process per core with a process manager or cluster. I'd watch event loop delay with `perf_hooks.monitorEventLoopDelay`, and its p99 is the signal I alert on.",
          keyPoints: [
            'Single JS thread driving libuv phases',
            'nextTick and microtasks run between callbacks and can starve I/O',
            'Network I/O is non-blocking at the OS level; fs, dns.lookup, crypto and zlib use the threadpool (default 4)',
            'Sync CPU work and bad regexes block the loop',
            'Worker threads, per-core processes, monitor event loop delay',
          ],
        },
        {
          id: 'api-node-loop-2',
          kind: 'mcq',
          bridge: 'Good. Quick check on the threadpool.',
          interviewer: 'Which of these operations is, by default, executed on the libuv threadpool?',
          options: [
            {
              text: 'Reading from an HTTP socket',
              why: 'Network sockets use non-blocking OS polling (epoll or kqueue) driven by the event loop, not threadpool threads.',
            },
            {
              text: 'fs.readFile',
              why: 'File system operations have no portable non-blocking OS interface, so libuv runs them on its threadpool. This is why a slow disk can exhaust the four default threads.',
            },
            {
              text: 'JSON.parse on a large string',
              why: 'JSON.parse is plain synchronous JavaScript on the main thread, so a huge payload blocks the loop and no threadpool is involved.',
            },
            {
              text: 'A setTimeout callback',
              why: 'Timers are managed by the loop\'s timers phase; the callback runs on the main thread.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-node-loop-3',
          kind: 'code-bug',
          bridge: 'Now your login problem. Here is the handler.',
          interviewer: 'Which line blocks the event loop?',
          code: {
            lang: 'typescript',
            source: `app.post('/login', async (req, res) => {
  const user = await users.findByEmail(req.body.email)
  if (!user) return res.status(401).end()
  const hash = crypto.pbkdf2Sync(req.body.password, user.salt, 600000, 32, 'sha256')
  const ok = crypto.timingSafeEqual(hash, user.passwordHash)
  res.status(ok ? 200 : 401).end()
})`,
          },
          bugLines: [4],
          explanation:
            'pbkdf2Sync runs the deliberately expensive key derivation on the main thread, so every login freezes the whole server for its duration. Use the async crypto.pbkdf2 (promisified), which runs on the libuv threadpool, or better scrypt or argon2 via a native binding. Remember the threadpool is small, so cap concurrent logins or raise UV_THREADPOOL_SIZE.',
          fixedSource: `const pbkdf2 = promisify(crypto.pbkdf2)

app.post('/login', async (req, res) => {
  const user = await users.findByEmail(req.body.email)
  if (!user) return res.status(401).end()
  const hash = await pbkdf2(req.body.password, user.salt, 600000, 32, 'sha256')
  const ok = crypto.timingSafeEqual(hash, user.passwordHash)
  res.status(ok ? 200 : 401).end()
})`,
        },
        {
          id: 'api-node-loop-4',
          kind: 'open',
          bridge: 'Fixed. But another endpoint resizes images and no async API exists for it.',
          interviewer: 'How do you handle genuinely CPU-heavy work in Node, and how do you scale across cores?',
          modelAnswer:
            "If the work is CPU-bound JavaScript or a native addon, the answer is to get it off the main thread. **Worker threads** run separate V8 isolates in the same process with their own event loop, and they communicate by message passing, with transferable buffers or `SharedArrayBuffer` to avoid copying. I use a pool such as Piscina, so I don't pay startup cost per task and so I can bound concurrency. For heavy or bursty work, a queue plus a separate worker service is better still, because it isolates failures and scales independently.\n\nTo use all cores for request handling, Node runs one event loop per process. I can use the `cluster` module or a process manager, but in containers I prefer **one process per container** and scale with replicas, letting the orchestrator handle restarts and balancing.\n\nThe trade-offs are that workers add memory and complexity, and it is easy to oversubscribe: if four request workers each spawn CPU workers on a 4-core pod, they fight each other. So I'd cap pool sizes against cores and re-run a load test to check that event loop delay stays flat while the heavy endpoint is under load.",
          keyPoints: [
            'Worker threads for CPU-bound work, ideally pooled',
            'Message passing and transferables to avoid copies',
            'Queue plus separate service for heavy or bursty work',
            'One process per core, or per container with replicas',
            'Cap pools against cores and verify event loop delay under load',
          ],
        },
      ],
      takeaway:
        'Node serves everything on one thread: use async APIs, offload CPU to worker threads or other processes, and watch event loop delay.',
    },

    // ───────────────────────── K. Node streams ─────────────────────────
    {
      id: 'api-node-streams',
      title: 'Streams and backpressure',
      level: 'deep',
      setup:
        'Customers want to export two gigabytes of task history as CSV from an Express endpoint, and the pod keeps getting OOM-killed.',
      steps: [
        {
          id: 'api-node-streams-1',
          kind: 'open',
          interviewer:
            'How do you stream a very large export from the database to the client without loading it all into memory, and what is backpressure?',
          modelAnswer:
            "I never build the whole result in memory. I read rows with a database cursor or a streaming query, transform them into CSV lines, and write them to the response as a stream, so memory stays bounded to a few chunks regardless of the export size.\n\n**Backpressure** is the mechanism that keeps a fast producer from overwhelming a slow consumer. A Node writable has an internal buffer with a high-water mark. When the buffer is full, `write()` returns `false`, which says stop writing until the `drain` event fires. If I ignore that signal, the data piles up in memory, which is exactly the OOM we see: the database reads far faster than a mobile client downloads.\n\nThe robust way is to not manage it by hand. `stream.pipeline`, or its promise version from `node:stream/promises`, connects readable, transforms and writable, propagates backpressure automatically, and destroys all streams if any of them errors. Async generators with `Readable.from` are a clean way to produce rows.\n\nTrade-offs: once headers are sent, I can't change the status code if the stream fails midway, so the client needs a way to detect truncation. I'd measure peak RSS while exporting with a slow client to prove memory stays flat.",
          keyPoints: [
            'Stream from a DB cursor through a transform to the response',
            'Backpressure: write() returns false, wait for drain',
            'Ignoring it buffers the whole export in memory',
            'Use pipeline, which also handles errors and cleanup',
            'Cannot change status after headers; verify memory with a slow client',
          ],
          code: {
            lang: 'typescript',
            source: `import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const csvCell = (s: string) => '"' + s.replaceAll('"', '""') + '"'

app.get('/export.csv', async (req, res) => {
  res.setHeader('Content-Type', 'text/csv')
  const toCsv = new Transform({
    writableObjectMode: true,
    transform(row, _enc, cb) {
      cb(null, row.id + ',' + csvCell(row.title) + '\\n')
    },
  })
  await pipeline(Readable.from(db.streamTasks(req.tenantId)), toCsv, res)
})`,
          },
        },
        {
          id: 'api-node-streams-2',
          kind: 'code-bug',
          bridge: 'Right. A teammate wrote the manual version, and it still gets OOM-killed on slow clients.',
          interviewer: 'Which line defeats the memory bound?',
          code: {
            lang: 'typescript',
            source: `async function exportRows(rows: AsyncIterable<string>, res: Writable) {
  for await (const line of rows) {
    res.write(line + '\\n')
  }
  res.end()
}`,
          },
          bugLines: [3],
          explanation:
            'write() returns false when the internal buffer is full, and the loop ignores it, so the database keeps pushing rows into memory faster than the client drains them. Wait for the drain event when write returns false, or just use pipeline, which does this for you.',
          fixedSource: `async function exportRows(rows: AsyncIterable<string>, res: Writable) {
  for await (const line of rows) {
    if (!res.write(line + '\\n')) await once(res, 'drain')
  }
  res.end()
}`,
        },
        {
          id: 'api-node-streams-3',
          kind: 'code-fill',
          bridge: 'Good. Let us write the safer version.',
          interviewer: 'Fill in the function from node:stream/promises that wires the streams with backpressure and cleanup.',
          lang: 'typescript',
          template: `import { ___ } from 'node:stream/promises'

await ___(Readable.from(rows), toCsv, res)`,
          blanks: [['pipeline'], ['pipeline']],
          explanation:
            'pipeline connects the streams, respects backpressure between each pair, and destroys all of them if one fails or the client disconnects, which avoids leaked database cursors and file descriptors. The promise version from node:stream/promises can be awaited in an async handler.',
        },
      ],
      takeaway:
        'Stream with pipeline so backpressure and cleanup are automatic; ignoring write() return values is how exports become OOM kills.',
    },

    // ───────────────────────── L. FastAPI internals ─────────────────────────
    {
      id: 'api-fastapi-internals',
      title: 'FastAPI dependencies, lifespan, middleware and Pydantic',
      level: 'core',
      setup:
        'The interviewer wants to see that you know FastAPI beyond the hello-world, since your last project used it heavily.',
      steps: [
        {
          id: 'api-fastapi-internals-1',
          kind: 'open',
          interviewer:
            'How do you manage a database pool, a Redis client and per-request resources in FastAPI, and how does that help with testing?',
          modelAnswer:
            "Process-wide resources, like the database pool and the Redis client, are created once in the **lifespan** handler, an async context manager passed to `FastAPI(lifespan=...)`. Startup code runs before the first request, I `yield`, and cleanup after the yield runs on shutdown, so connections are closed properly. I store the objects on `app.state`. That replaces the older startup and shutdown events.\n\nPer-request resources use **dependency injection** with `Depends`. A dependency that yields, such as a database session or a transaction, runs its setup before the handler and its teardown after the response, even when the handler raises. Dependencies compose, so `current_user` can depend on a token parser, and the policy check can depend on `current_user`.\n\nThis helps testing because every dependency is a seam: `app.dependency_overrides[get_db] = fake` swaps it for a test double or a session bound to a test container without touching the handler. It also keeps handlers thin and pushes logic into plain functions that are easy to unit test.\n\nPitfalls: heavy work inside a dependency runs on every request, and a sync `def` dependency runs in the threadpool, so I keep the types of dependencies consistent with what they do.",
          keyPoints: [
            'Lifespan creates and closes process-wide resources',
            'Depends with yield for per-request setup and teardown',
            'Dependencies compose into auth and policy layers',
            'dependency_overrides as the test seam',
            'Sync deps run in the threadpool; avoid heavy work per request',
          ],
        },
        {
          id: 'api-fastapi-internals-2',
          kind: 'code-fill',
          bridge: 'Show me the lifespan part.',
          interviewer: 'Complete the lifespan handler and attach it to the app.',
          lang: 'python',
          template: `@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await asyncpg.create_pool(settings.database_url, max_size=5)
    ___
    await app.state.pool.close()

app = FastAPI(___=lifespan)`,
          blanks: [['yield'], ['lifespan']],
          explanation:
            'Everything before yield is startup and everything after is shutdown, so the pool is closed even on a clean stop. The handler is passed with the lifespan keyword argument of FastAPI, replacing the deprecated on_event startup and shutdown hooks.',
        },
        {
          id: 'api-fastapi-internals-3',
          kind: 'mcq',
          bridge: 'Good. Middleware next, because we want request IDs in every log line.',
          interviewer:
            'You call app.add_middleware(RequestIdMiddleware) and then app.add_middleware(AccessLogMiddleware). Which one sees an incoming request first?',
          options: [
            {
              text: 'RequestIdMiddleware, because it was added first.',
              why: 'In Starlette each added middleware wraps the previous ones, so the first one added ends up innermost, not outermost.',
            },
            {
              text: 'AccessLogMiddleware, because the last one added is the outermost layer.',
              why: 'Starlette builds the stack so the last middleware added wraps all the others. So the access log would run before request IDs exist, and cannot log them. Add the request ID middleware last to make it outermost.',
            },
            {
              text: 'They run in parallel, so order does not matter.',
              why: 'Middleware forms a nested chain around the app; each wraps the next, and they never run in parallel.',
            },
            {
              text: 'The order is alphabetical by class name.',
              why: 'Order comes from registration, not names.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-fastapi-internals-4',
          kind: 'open',
          bridge: 'Right, so register the request ID last. One more: our payloads are large.',
          interviewer: 'What is the cost of Pydantic validation, and how do you decide when it matters?',
          modelAnswer:
            "Validation is not free. Pydantic v2 has a core written in Rust, so it is much faster than v1, but every request body is parsed and validated, and then the response goes through `response_model` validation and serialization again. For small payloads that is microseconds and irrelevant next to a database call. For big nested payloads, thousands of items per request, it can become a measurable share of CPU, and because it runs on the event loop it adds to loop lag.\n\nI would not guess. I profile a realistic payload, for example with a flame graph from py-spy, and compare CPU in validation versus the rest of the handler. If it matters, there are options. Validate at the edge and then pass already-validated models inward instead of revalidating. Use simpler types, avoid expensive custom validators, and use `TypeAdapter` for list-heavy cases. For read-heavy endpoints returning big lists, skip building models and return pre-serialized data, accepting that I lose automatic output validation. For bulk ingest I might accept a stream or an NDJSON batch and process it in chunks off the loop.\n\nThe principle: keep validation strict at the boundary, because that is the safety, and only optimize after measurement.",
          keyPoints: [
            'Pydantic v2 core is fast but validation still costs CPU on the loop',
            'Request and response models both cost',
            'Matters for large nested payloads; measure with a profiler first',
            'Options: validate once, simpler types, TypeAdapter, bypass for hot read paths, chunk bulk input',
            'Keep boundary validation strict',
          ],
        },
      ],
      takeaway:
        'Use lifespan for process resources, Depends for per-request ones, mind middleware order, and measure before optimizing validation.',
    },

    // ───────────────────────── M. Idempotency and queues ─────────────────────────
    {
      id: 'api-idempotency-queues',
      title: 'Idempotency keys and real job queues',
      level: 'deep',
      setup:
        'Mobile clients on flaky networks retry POST requests, and some endpoints trigger slow work such as exports and emails.',
      steps: [
        {
          id: 'api-idempotency-queues-1',
          kind: 'open',
          interviewer:
            'A client times out on POST /tasks and retries, and now there are two tasks. How do you design idempotency keys for POST, and what edge cases worry you?',
          modelAnswer:
            "The client sends an `Idempotency-Key` header, a UUID generated once per logical operation and reused on retries. The server stores the key together with a fingerprint of the request and the stored response, scoped by tenant, so one customer can't collide with another. On a repeat, it returns the saved response instead of doing the work again.\n\nThe edge cases are what I worry about. First, **concurrency**: two retries can arrive at once, so I have to claim the key atomically, with a unique constraint or `SET NX`, in the same transaction as the write where possible, and make the second request wait or get a 409. Checking and then inserting leaves a race. Second, **same key, different body**: that's a client bug, so I compare the fingerprint and return 422. Third, **crashes**: a key marked in-progress by a dead request needs a lock timeout. Fourth, retention: keys expire after maybe 24 hours.\n\nThe best store is the primary database, since I can insert the key and the task in one transaction and get exactly-once effects locally. Redis is faster but can't be atomic with the write. I'd measure duplicate-creation rate and the hit rate of replays.",
          keyPoints: [
            'Client-generated key per logical operation, scoped by tenant',
            'Stores request fingerprint and response; replays return the saved response',
            'Atomic claim of the key to handle concurrent retries',
            'Same key with different body is rejected',
            'Crash handling, expiry, and preferring the same DB transaction',
          ],
        },
        {
          id: 'api-idempotency-queues-2',
          kind: 'code-bug',
          bridge: 'Here is a version using Redis. It passes tests but duplicates tasks in production.',
          interviewer: 'What is the flaw?',
          code: {
            lang: 'python',
            source: `async def create_task(body: TaskIn, key: str = Header(alias="Idempotency-Key")):
    cached = await redis.get(f"idem:{key}")
    if cached:
        return json.loads(cached)
    task = await repo.insert(body)
    await redis.set(f"idem:{key}", task.model_dump_json(), ex=86400)
    return task`,
          },
          bugLines: [2, 6],
          explanation:
            'Checking for the key and storing it later is a race. Two concurrent retries both miss the cache at line 2, both insert a task, and both write at line 6. The key must be claimed atomically before the work, with SET NX (or a database unique constraint), then updated with the result. It should also be scoped by tenant.',
          fixedSource: `async def create_task(body: TaskIn, user: User = Depends(current_user), key: str = Header(alias="Idempotency-Key")):
    slot = f"idem:{user.tenant_id}:{key}"
    if not await redis.set(slot, "in-progress", nx=True, ex=86400):
        cached = await redis.get(slot)
        if cached == b"in-progress":
            raise HTTPException(status_code=409, detail="request in progress")
        return json.loads(cached)
    try:
        task = await repo.insert(body)
    except Exception:
        await redis.delete(slot)
        raise
    await redis.set(slot, task.model_dump_json(), ex=86400)
    return task`,
        },
        {
          id: 'api-idempotency-queues-3',
          kind: 'mcq',
          bridge: 'Good. Now the slow work. The team wants to use FastAPI BackgroundTasks for everything.',
          interviewer: 'Which job genuinely needs a real queue and workers rather than BackgroundTasks?',
          options: [
            {
              text: 'Writing a debug line to an audit log after the response.',
              why: 'This is cheap, and losing it on a crash is tolerable. BackgroundTasks is acceptable here.',
            },
            {
              text: 'Charging a customer\'s card and retrying with backoff if the provider is down, surviving restarts and deploys.',
              why: 'BackgroundTasks run in the same process after the response and are lost if the pod dies. Durable, retryable work needs a persistent queue (Celery, Arq, SQS workers) with retries and a dead-letter queue.',
            },
            {
              text: 'Invalidating a local in-process cache entry.',
              why: 'This is process-local state, so it belongs in the same process and BackgroundTasks or even inline code is fine.',
            },
            {
              text: 'Incrementing a request counter metric.',
              why: 'Metrics are in-process and best-effort, no queue needed.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-idempotency-queues-4',
          kind: 'open',
          bridge: 'So we need a queue. Design the pipeline for the export job.',
          interviewer:
            'How do you structure the API and workers for a durable export job, and what guarantees can you actually offer?',
          modelAnswer:
            "The endpoint validates the request, writes a job row in `pending` state, enqueues a message, and returns **202 Accepted** with a job resource, `Location: /exports/{id}`, that the client polls or receives a webhook for. A separate worker pool consumes the queue, produces the file, uploads it to object storage and marks the job done.\n\nGuarantees: queues like SQS and most Celery or Arq setups give **at-least-once** delivery, so a job can run twice if a worker dies mid-task or the visibility timeout expires. So handlers must be idempotent: for example the output key is derived from the job ID, and the status transition is conditional. I'd configure the visibility timeout longer than the task, bounded retries with exponential backoff and jitter, and a dead-letter queue with an alert so poison messages are visible.\n\nThe subtle part is the dual write: committing the job row and publishing the message aren't atomic. If I enqueue before commit, the worker may not find the row, and if I commit and then crash, no message is sent. A transactional outbox solves that, or a periodic sweeper that re-enqueues stale pending jobs.\n\nI'd monitor queue depth, age of the oldest message, and failure rate, and autoscale workers on depth.",
          keyPoints: [
            '202 Accepted with a pollable job resource',
            'Persistent queue and separate workers',
            'At-least-once delivery means idempotent handlers',
            'Retries with backoff, visibility timeout, dead-letter queue',
            'Dual-write problem solved by outbox or sweeper; monitor depth and age',
          ],
        },
      ],
      takeaway:
        'Claim idempotency keys atomically, use BackgroundTasks only for disposable work, and design real queues around at-least-once delivery.',
    },

    // ───────────────────────── N. Outbound robustness ─────────────────────────
    {
      id: 'api-robust-outbound',
      title: 'Timeouts, retries and rate limiting',
      level: 'core',
      setup:
        'The task API calls a profile service and a billing provider, and also needs to protect itself from noisy tenants.',
      steps: [
        {
          id: 'api-robust-outbound-1',
          kind: 'open',
          interviewer:
            'The billing provider has a slow day and your whole API starts timing out, even endpoints that never touch billing. What happened, and how do you make this survivable?',
          modelAnswer:
            "Most likely there were no timeouts, or very long ones, on the outbound calls. Each request waiting on billing holds a worker slot, a connection and often a database transaction. As slow calls pile up, the pool, the threadpool or the event loop's capacity fills with waiters, and then even unrelated endpoints can't get a slot. It's a cascading failure from one slow dependency.\n\nThe fixes are layered. First, an explicit **timeout on every outbound call**, split into connect and read, and shorter than the caller's own deadline, so the total budget is respected. Second, **retries only for idempotent calls**, a small number, with exponential backoff and jitter, and never retries stacked at several layers, which multiply load. Third, a **circuit breaker** that fails fast while the dependency is unhealthy. Fourth, **bulkheads**: separate connection pools or concurrency limits per dependency, so billing can exhaust only its own budget. Fifth, graceful degradation where possible, for example queueing the billing call.\n\nI'd verify with fault injection, adding latency to the billing stub in a k6 run and checking that unrelated endpoints keep their p99. The metrics I'd watch are outbound latency, timeout counts and pool saturation.",
          keyPoints: [
            'Slow dependency holds resources and cascades',
            'Timeouts on every call, connect and read, within the caller deadline',
            'Retries only when idempotent, with backoff and jitter, not stacked',
            'Circuit breaker and bulkheads per dependency',
            'Verify with fault injection and watch saturation metrics',
          ],
        },
        {
          id: 'api-robust-outbound-2',
          kind: 'code-bug',
          bridge: 'Let me show you the profile client, since this is where it likely started.',
          interviewer: 'Which line is the production risk?',
          code: {
            lang: 'python',
            source: `def fetch_profile(user_id: str) -> dict:
    resp = httpx.get(f"{PROFILE_URL}/users/{user_id}", timeout=None)
    resp.raise_for_status()
    return resp.json()`,
          },
          bugLines: [2],
          explanation:
            'timeout=None disables every timeout, so a hung profile service blocks the caller indefinitely and ties up a worker. Set explicit connect and read timeouts, for example httpx.Timeout(5.0, connect=2.0), that fit inside the endpoint\'s own deadline. Note that the requests library has no default timeout at all, so the same mistake is easy to make by omission.',
          fixedSource: `def fetch_profile(user_id: str) -> dict:
    resp = httpx.get(f"{PROFILE_URL}/users/{user_id}", timeout=httpx.Timeout(5.0, connect=2.0))
    resp.raise_for_status()
    return resp.json()`,
        },
        {
          id: 'api-robust-outbound-3',
          kind: 'oneword',
          bridge: 'Good. Now the inbound side: a tenant is hammering the API.',
          interviewer: 'Which HTTP response header tells a client how long to wait before retrying after a 429?',
          accepted: ['Retry-After', 'RetryAfter'],
          explanation:
            'Retry-After carries either a number of seconds or an HTTP date. Returning it with 429 lets well-behaved clients back off instead of retrying immediately and making the overload worse. Many APIs also add RateLimit headers describing quota and remaining requests.',
        },
        {
          id: 'api-robust-outbound-4',
          kind: 'open',
          bridge: 'Right. Design the limiter behind that 429.',
          interviewer:
            'You run several API pods. How do you implement per-tenant rate limiting, and what happens if Redis is down?',
          modelAnswer:
            "An in-process counter is wrong with several pods, since each pod would allow its own quota, so I use a shared store, Redis. Per tenant, and often per route class, I need an atomic check-and-update.\n\nAlgorithm choice. A **fixed window** counter, `INCR` plus `EXPIRE`, is the simplest and cheapest but allows a burst of double the limit across a window boundary. A **sliding window** is smoother but costs more memory. A **token bucket** allows controlled bursts with a steady refill rate and is what I usually pick. I implement it as a Lua script so read, compute and write are atomic in one round trip.\n\nResponses: **429** with `Retry-After` and informative rate-limit headers. I key by tenant ID from the verified token, not by IP alone, with a separate IP limit for unauthenticated routes such as login.\n\nFailure mode: if Redis is down, I choose deliberately. For most endpoints I **fail open**, allowing the request and alerting, since an outage in the limiter shouldn't take the API down, maybe with a tiny local fallback limit. For abuse-sensitive endpoints like login or SMS, I fail closed. I'd put a short timeout on the Redis call and monitor limiter latency and the deny rate.",
          keyPoints: [
            'Needs shared state across pods; atomic operations',
            'Compares fixed window, sliding window and token bucket',
            'Token bucket implemented in Lua for atomicity',
            '429 with Retry-After, keyed by tenant',
            'Explicit fail-open vs fail-closed decision with timeout and alerts',
          ],
        },
        {
          id: 'api-robust-outbound-5',
          kind: 'code-fill',
          bridge: 'Let us do the simple version first.',
          interviewer: 'Fill in the Redis commands for a fixed-window counter that expires after 60 seconds.',
          lang: 'python',
          template: `async def hit(tenant_id: str) -> int:
    key = f"rl:{tenant_id}:{int(time.time() // 60)}"
    count = await redis.___(key)
    if count == 1:
        await redis.___(key, 60)
    return count`,
          blanks: [['incr'], ['expire']],
          explanation:
            'INCR atomically increments and returns the new count, and the first hit in a window sets the TTL so the key cleans itself up. There is a small gap: if the process dies between INCR and EXPIRE the key never expires, so production code sets both in a pipeline or a Lua script. Fixed windows also allow double bursts at the boundary.',
        },
      ],
      takeaway:
        'Put a timeout on every outbound call, retry carefully, isolate dependencies, and rate limit per tenant with an atomic shared counter and a deliberate failure mode.',
    },

    // ───────────────────────── O. Lifecycle ─────────────────────────
    {
      id: 'api-lifecycle',
      title: 'Graceful shutdown, health checks and configuration',
      level: 'core',
      setup:
        'Every deploy of the task API causes a small burst of 502s, and last week a database blip caused a restart storm.',
      steps: [
        {
          id: 'api-lifecycle-1',
          kind: 'open',
          interviewer:
            'Rolling deploys cause a handful of failed requests each time. Walk me through what a graceful shutdown should look like in a container on Kubernetes.',
          modelAnswer:
            "On termination Kubernetes sends **SIGTERM**, and removing the pod from Service endpoints happens concurrently, so traffic may still arrive for a moment. A graceful shutdown means: stop being ready, stop accepting new connections, finish in-flight requests, close resources, and exit before the grace period ends.\n\nConcretely, the handler for SIGTERM flips readiness to failing, optionally after a short `preStop` sleep of a few seconds so endpoint removal propagates. Then I call the server's close, which stops accepting new connections while in-flight requests complete, with a hard timeout slightly under `terminationGracePeriodSeconds`. After that I drain background work, close the database pool and flush logs and traces. Idle keep-alive connections need closing too, otherwise they keep the server open.\n\nCommon bugs: the app runs as a child of a shell script so it never receives SIGTERM, exec form of the command is needed, or the handler calls `process.exit` immediately and cuts requests off. Long-running jobs need to be resumable, since the grace period is finite.\n\nI'd verify by running k6 during a rolling update and asserting zero failed requests, and I'd chaos-test by killing pods during load.",
          keyPoints: [
            'SIGTERM then stop being ready, stop accepting, drain in-flight',
            'preStop delay to cover endpoint propagation',
            'Hard timeout below terminationGracePeriodSeconds',
            'Close pools, flush telemetry, close keep-alive connections',
            'PID 1 and exec form so signals arrive; verify with load test during rollout',
          ],
        },
        {
          id: 'api-lifecycle-2',
          kind: 'mcq',
          bridge: 'Good. The restart storm: the database had a thirty second blip.',
          interviewer:
            'When the database is unreachable, which endpoint should report failure so Kubernetes behaves sensibly, and why?',
          options: [
            {
              text: 'Liveness should fail, so Kubernetes restarts the pod and reconnects.',
              why: 'Restarting does not fix a database outage, and it kills every pod at once, turning a blip into a full outage and a thundering herd of reconnects.',
            },
            {
              text: 'Both liveness and readiness should fail, to be safe.',
              why: 'Failing liveness still triggers the restart storm. The two probes answer different questions and should not both depend on external services.',
            },
            {
              text: 'Readiness may fail so traffic is withheld, while liveness stays a cheap check that the process is responsive.',
              why: 'Readiness controls whether the pod receives traffic, and liveness decides whether to restart. Dependency health belongs in readiness at most, and many teams even keep shared dependencies out of it to avoid removing all pods at once.',
            },
            {
              text: 'Neither probe; rely on application retries.',
              why: 'Probes are still needed to detect a stuck process and to gate traffic during startup and shutdown.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'api-lifecycle-3',
          kind: 'code-bug',
          bridge: 'Back to deploy errors. Here is the Express shutdown code.',
          interviewer: 'Which line causes the dropped requests?',
          code: {
            lang: 'typescript',
            source: `const server = app.listen(3000)

process.on('SIGTERM', () => {
  console.log('shutting down')
  process.exit(0)
})`,
          },
          bugLines: [5],
          explanation:
            'process.exit(0) terminates immediately, so in-flight requests are cut off and open connections reset, which appears as 502s from the load balancer. Call server.close() to stop accepting new connections, let in-flight requests finish, close the pool, and exit in the close callback, with a timeout as a fallback.',
          fixedSource: `const server = app.listen(3000)

process.on('SIGTERM', () => {
  console.log('shutting down')
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
  server.closeIdleConnections()
  setTimeout(() => process.exit(1), 25_000).unref()
})`,
        },
        {
          id: 'api-lifecycle-4',
          kind: 'code-fill',
          bridge: 'Finally, configuration. The twelve-factor approach says what?',
          interviewer: 'Complete the settings class that reads configuration from environment variables with an APP_ prefix.',
          lang: 'python',
          template: `from pydantic_settings import ___, SettingsConfigDict

class Settings(___):
    database_url: str
    redis_url: str
    model_config = SettingsConfigDict(env_prefix="APP_")`,
          blanks: [['BaseSettings'], ['BaseSettings']],
          explanation:
            'BaseSettings from the pydantic-settings package reads and validates values from the environment, so a missing or malformed DATABASE_URL fails fast at startup rather than on the first request. This follows twelve-factor config: no secrets in code or images, with the same artifact promoted across environments and only the environment changing.',
        },
      ],
      takeaway:
        'Shut down by draining, not exiting; keep liveness cheap and readiness honest; read config from the environment and fail fast.',
    },

    // ───────────────────────── P. Testing ─────────────────────────
    {
      id: 'api-testing',
      title: 'Testing an API at the right boundaries',
      level: 'core',
      setup:
        'The test suite takes twelve minutes, is full of mocks, and still let a broken SQL query reach production.',
      steps: [
        {
          id: 'api-testing-1',
          kind: 'open',
          interviewer:
            'How would you structure tests for a FastAPI service backed by Postgres and calling two external APIs? Distinguish unit, integration and contract tests.',
          modelAnswer:
            "I want most of the confidence from fast tests and the rest from a thin set of realistic ones. **Unit tests** cover pure logic: pagination cursor encoding, policy decisions, pricing rules. They have no I/O and run in milliseconds.\n\n**Integration tests** run the real app through its HTTP interface against a real Postgres, started with **Testcontainers** so it matches production's version and extensions. They catch what mocks can't: wrong SQL, missing indexes, migration errors, transaction behavior. To keep them fast I start the container once per session, apply migrations once, and isolate tests with a transaction rolled back after each one, or truncate tables. I swap the auth dependency with `dependency_overrides`, not the database.\n\n**Contract tests** protect the boundaries. For my API, I check responses against the OpenAPI schema, for example with schemathesis, or consumer-driven contracts such as Pact so integrators don't break. For external APIs I verify my client against the provider's published spec or recorded interactions.\n\nI'd mock at the edge of my system, the third party's HTTP boundary, never my own database layer. The metrics I care about are suite time, flake rate, and escaped defects, and I'd run the integration tier in CI on every pull request.",
          keyPoints: [
            'Unit tests for pure logic with no I/O',
            'Integration tests against real Postgres via Testcontainers',
            'Fast isolation: shared container, rollback or truncate',
            'Contract tests via OpenAPI or consumer-driven contracts',
            'Mock only at external boundaries',
          ],
        },
        {
          id: 'api-testing-2',
          kind: 'mcq',
          bridge: 'Good. Let me probe the mocking boundary.',
          interviewer: 'Your service calls a third-party tax API over HTTP. Where do you place the test double?',
          options: [
            {
              text: 'Mock the SQLAlchemy session so tests never need a database.',
              why: 'That mocks your own persistence, hiding the exact class of bug that reached production: invalid SQL and constraint behavior.',
            },
            {
              text: 'Stub the third party at the HTTP boundary, with a tool such as respx or WireMock, so your real client code, serialization and error handling are exercised.',
              why: 'The double sits at the edge you do not own. Your own client code, timeouts and parsing still run, and you can simulate 500s and slow responses.',
            },
            {
              text: 'Patch the private helper function inside your service that builds the request.',
              why: 'Patching internals couples tests to implementation, so refactors break tests that should still pass, and the real request path is untested.',
            },
            {
              text: 'Call the real tax API from the test suite.',
              why: 'It makes tests slow, flaky, rate limited and possibly billable, and you cannot reliably produce failure cases.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'api-testing-3',
          kind: 'code-fill',
          bridge: 'Good. Show me the test wiring for the auth dependency.',
          interviewer: 'Fill in the attribute that swaps a dependency in tests and the call that resets it afterwards.',
          lang: 'python',
          template: `@pytest.fixture
def client():
    app.___[current_user] = lambda: User(id=1, tenant_id=7, role="member")
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.___()`,
          blanks: [['dependency_overrides'], ['clear']],
          explanation:
            'FastAPI exposes app.dependency_overrides, a dict mapping the original dependency to a replacement, so you can fake the identity without touching handler code. Clearing it after the test prevents the override leaking into other tests, which is a common source of order-dependent failures.',
        },
      ],
      takeaway:
        'Keep logic tests fast and pure, run integration tests against real containers, and only mock the boundaries you do not own.',
    },
    // ───────────────────────── Q. Webhooks ─────────────────────────
    {
      id: 'api-webhooks',
      title: 'Receiving webhooks safely',
      level: 'core',
      setup:
        'You are integrating a billing provider that calls your API when an invoice is paid. The interviewer wants to know what can go wrong at that endpoint.',
      steps: [
        {
          id: 'api-webhooks-1',
          kind: 'open',
          interviewer:
            'The billing provider will POST invoice events to a public URL on your API. How do you make that endpoint safe and reliable?',
          modelAnswer:
            "The URL is public, so anyone can call it. I only trust a request after verifying its **signature**: an HMAC of the raw request body, using a secret shared with the provider, compared in constant time. The detail that bites people is that it must be the exact raw bytes. If I parse the JSON and re-serialize it, whitespace and key order change and the signature never matches. Providers also send a timestamp inside the signed payload, and I reject anything older than a few minutes, so a captured request can't be replayed.\n\nThen reliability. Providers retry on any non-2xx or timeout, so I will see duplicates and out-of-order events. I store the event id with a unique constraint and ignore repeats, and I don't assume ordering: I check the object's current state or version before acting.\n\nI also acknowledge quickly. The handler verifies, writes the raw event to an inbox table or queue, and returns 200 within a second or two. A worker does the real work, so a slow downstream call doesn't cause timeouts and a retry storm. I'd alert on signature failures and on inbox age.",
          keyPoints: [
            'Verifies an HMAC over the raw body with a constant-time compare',
            'Rejects stale timestamps to stop replay',
            'Dedupes by event id with a unique constraint',
            'Does not rely on ordering; checks current state',
            'Acks fast after persisting, processes asynchronously',
          ],
          code: {
            lang: 'python',
            source: `@app.post("/webhooks/billing")
async def billing_webhook(request: Request, x_signature: str = Header(), x_timestamp: str = Header()):
    raw = await request.body()
    if abs(time.time() - int(x_timestamp)) > 300:
        raise HTTPException(status_code=400, detail="stale")
    expected = hmac.new(SECRET, x_timestamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, x_signature):
        raise HTTPException(status_code=401)
    await inbox.insert_if_new(event_id=json.loads(raw)["id"], body=raw)
    return {"ok": True}`,
          },
        },
        {
          id: 'api-webhooks-2',
          kind: 'code-bug',
          bridge: 'Good. This is what the first version looked like, and it rejects roughly half of the real events in production.',
          interviewer: 'Which lines break signature verification?',
          code: {
            lang: 'python',
            source: `@app.post("/webhooks/billing")
async def billing_webhook(request: Request, x_signature: str = Header()):
    payload = await request.json()
    expected = hmac.new(SECRET, json.dumps(payload).encode(), hashlib.sha256).hexdigest()
    if expected != x_signature:
        raise HTTPException(status_code=401)
    await handle(payload)`,
          },
          bugLines: [4, 5],
          explanation:
            'Line 4 hashes a re-serialized body, which differs from the bytes the provider signed in whitespace, key order or number formatting, so valid events fail. Verify against the raw bytes from request.body(). Line 5 compares with !=, which can leak timing information; use hmac.compare_digest. The handler also does all the work inline, which belongs behind a quick ack.',
          fixedSource: `@app.post("/webhooks/billing")
async def billing_webhook(request: Request, x_signature: str = Header()):
    raw = await request.body()
    expected = hmac.new(SECRET, raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, x_signature):
        raise HTTPException(status_code=401)
    await inbox.insert_if_new(event_id=json.loads(raw)["id"], body=raw)`,
        },
        {
          id: 'api-webhooks-3',
          kind: 'mcq',
          bridge: 'Fixed. Now the provider says your endpoint timed out on 3 percent of deliveries and is retrying them for three days.',
          interviewer: 'Your handler does about 20 seconds of work inline. What is the right change?',
          options: [
            {
              text: 'Verify the signature, persist the raw event, return 200 immediately, and process it from a queue or inbox worker.',
              why: 'Correct. The provider only needs to know you received it. Persisting first means nothing is lost, and the unique event id makes retries harmless.',
            },
            {
              text: 'Ask the provider to raise its timeout to 30 seconds.',
              why: 'Provider timeouts are usually fixed and short, and long inline work still blocks your workers under load.',
            },
            {
              text: 'Return 200 before verifying the signature so the provider stops retrying.',
              why: 'Acknowledging unauthenticated requests lets anyone inject events, and you lose the signal that something is wrong.',
            },
            {
              text: 'Return 500 on timeouts so the provider backs off.',
              why: 'A 500 makes the provider retry more, adding load while you are already slow.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Verify an HMAC over the raw body in constant time, reject stale timestamps, dedupe by event id, and ack fast before doing the work asynchronously.',
    },

    // ───────────────────────── R. Observability ─────────────────────────
    {
      id: 'api-observability',
      title: 'Metrics, logs and what you page on',
      level: 'core',
      setup:
        'The service has no dashboards worth the name, and the last incident took two hours to localize. The interviewer asks how you would instrument it.',
      steps: [
        {
          id: 'api-observability-1',
          kind: 'open',
          interviewer:
            'How would you instrument a FastAPI service so that when p99 spikes you can find the cause in minutes rather than hours?',
          modelAnswer:
            "I want three signals that join up. **Metrics** for the shape: rate, errors and duration per route, as a histogram so I can compute percentiles across pods, plus saturation numbers like database pool wait time, in-flight requests and event loop lag, and per-dependency outbound latency. **Structured logs**, JSON, one line per request with a request id, tenant, route, status and duration, and the request id on every log line. **Traces** with OpenTelemetry, so I can see that a slow request spent 800 ms in one downstream call or ran 40 queries.\n\nThe discipline is in the labels. I label by route template, like `/tasks/{task_id}`, never the raw path, and never by user or request id, because every distinct value creates a new time series and the metrics store falls over.\n\nWhen p99 spikes, the path is: which route, which status, then which dependency from the trace, then the logs for one slow request id. I'd also record deploy markers on the graphs, since the first question is always what changed.\n\nThe measure of success is practice: can someone who didn't write the code localize a synthetic fault in ten minutes.",
          keyPoints: [
            'Rate, errors and duration per route; histograms for percentiles',
            'Saturation signals: pool wait, in-flight, loop lag, dependency latency',
            'Structured logs with a request id; traces for per-request breakdown',
            'Route templates as labels, never raw paths or user ids',
            'Deploy markers and a localization drill',
          ],
          code: {
            lang: 'python',
            caption: 'Latency histogram labelled by route template.',
            source: `REQUEST_SECONDS = Histogram("http_request_seconds", "Latency", ["method", "route", "status"])

@app.middleware("http")
async def timing(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    route = request.scope.get("route")
    label = route.path if route else "unmatched"
    REQUEST_SECONDS.labels(request.method, label, str(response.status_code)).observe(time.perf_counter() - start)
    return response`,
          },
        },
        {
          id: 'api-observability-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate added the metric like this last month, and the metrics server now runs out of memory every few days.',
          interviewer: 'Which line causes it?',
          code: {
            lang: 'python',
            source: `from prometheus_client import Histogram

REQUEST_SECONDS = Histogram("http_request_seconds", "Latency", ["path", "status"])

@app.middleware("http")
async def timing(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    REQUEST_SECONDS.labels(request.url.path, str(response.status_code)).observe(time.perf_counter() - start)
    return response`,
          },
          bugLines: [9],
          explanation:
            'The raw path contains ids, so /tasks/8f3a... and /tasks/91bc... are different label values. Each one creates a new time series (and a histogram creates many buckets per series), so cardinality grows without bound. Label by the matched route template, such as /tasks/{task_id}, which has a small fixed set of values.',
          fixedSource: `from prometheus_client import Histogram

REQUEST_SECONDS = Histogram("http_request_seconds", "Latency", ["route", "status"])

@app.middleware("http")
async def timing(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    route = request.scope.get("route")
    label = route.path if route else "unmatched"
    REQUEST_SECONDS.labels(label, str(response.status_code)).observe(time.perf_counter() - start)
    return response`,
        },
        {
          id: 'api-observability-3',
          kind: 'open',
          bridge: 'Right. Now alerting: the on-call is paged ten times a week and ignores most of it.',
          interviewer: 'What do you page on, and what do you leave as a ticket or a dashboard?',
          modelAnswer:
            "I page on symptoms the user would feel, not on causes. The pages are an error ratio or latency SLO burning too fast, for example the fraction of requests failing or slower than the target over the last few minutes against the error budget for the month, using both a short and a long window so a brief blip doesn't wake anyone and a slow burn still does. Every page must be urgent, actionable and need a human now, and it links to a dashboard and a runbook.\n\nCauses like high CPU, a full disk trending toward full in three days, a queue depth rising, or one pod restarting are tickets or dashboard items. They are useful for diagnosis, but a CPU spike that users never notice is not a reason to wake someone. The exception is a clear precursor with a deadline, like a disk that will fill in an hour.\n\nI'd review pages monthly: any page that was ignored, auto-resolved or had no action gets deleted or demoted. I'd track pages per week per on-call and the share that led to action, because alert fatigue is how real incidents get missed.",
          keyPoints: [
            'Pages on user-visible symptoms, ideally SLO burn rate',
            'Short and long windows to avoid flapping and catch slow burns',
            'Every page is urgent, actionable, linked to a runbook',
            'Causes and saturation go to tickets and dashboards, except hard deadlines',
            'Reviews and prunes noisy alerts',
          ],
        },
      ],
      takeaway:
        'Instrument rate, errors, duration and saturation with bounded labels, join logs and traces by request id, and page only on symptoms the user can feel.',
    },

  ],
}
