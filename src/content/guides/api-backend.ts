import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "api-backend",
  "intro": "This guide teaches how a backend API works and why it fails, then has you build the failures yourself. It covers REST resource modeling and status codes, error formats and versioning, pagination, sessions and JWTs, OAuth2 with PKCE, tenant isolation, Python and Node concurrency, FastAPI internals, testing, idempotency, webhooks, timeouts, retries, rate limiting, graceful shutdown and observability. Each concept section ends with code and its real output, run on Python 3.12, Node 20, Postgres 16 and Redis 7. Four labs at the end (pagination, idempotency, rate limiting, tenant isolation) each make you break something on purpose and read the symptom. It does not cover gRPC or GraphQL servers in depth, API gateways, message brokers beyond the principles, or cloud-specific deployment; the sources point onward.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "http-resources",
      "title": "HTTP and resources: the contract your API makes",
      "blocks": [
        {
          "type": "p",
          "text": "The core move is to model **resources**, which are nouns with identifiers, and let the HTTP method carry the verb. A task manager has projects and tasks. `POST /projects/{id}/tasks` creates a task inside a project, `GET /tasks/{id}` reads it, `PATCH /tasks/{id}` changes some fields, `DELETE /tasks/{id}` removes it. Nest a path only where ownership is real (a task cannot exist without a project); once you have the task id, address it directly so the URL stays short and the permission check has one place to live. Assigning a task is just setting `assignee_id`, and archiving is a `status` change. When an action truly has side effects and no clean noun, such as sending an invoice, a sub-resource like `POST /invoices/{id}/send` is a reasonable exception. Say so in the docs instead of pretending it is pure REST."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Safe method",
              "meaning": "A method that does not change server state by design: GET, HEAD, OPTIONS. Crawlers, prefetchers and caches may call these freely."
            },
            {
              "term": "Idempotent method",
              "meaning": "Repeating the request leaves the server in the same state as sending it once. GET, HEAD, OPTIONS, PUT and DELETE are idempotent per RFC 9110. POST and PATCH are not guaranteed to be."
            },
            {
              "term": "Resource",
              "meaning": "A thing the API exposes under a stable identifier (a URL), such as a task. The same resource can have several representations, usually JSON."
            },
            {
              "term": "Status code",
              "meaning": "A three-digit result class: 2xx success, 3xx redirect, 4xx the client is at fault, 5xx the server is at fault. Monitoring and retry logic key off it."
            },
            {
              "term": "Location header",
              "meaning": "On a 201 Created response, the URL of the new resource, so the client does not have to guess it."
            }
          ]
        },
        {
          "type": "p",
          "text": "Idempotency decides what a client may retry on its own. A timeout leaves the client not knowing whether the server acted. A retried GET or PUT is harmless; a retried POST may create a second task, the double-charge bug behind Section 9 and Lab 2."
        },
        {
          "type": "p",
          "text": "Status codes are the part of the contract that machines read, so keep the classes strict. **400** is a request that cannot be parsed. **401** means no valid credentials; **403** means valid credentials without permission. **404** is not found. **409** is a conflict with current state, for example a duplicate slug. **422** is well-formed but semantically invalid, which is what FastAPI returns for a body that fails validation. **429** is rate limited. The costly mistake is returning 200 with an error in the body: caches treat it as success, dashboards show a healthy error rate, and the mobile app parses an error object as if it were a task. Let the status code carry the meaning."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A complete small API in one file. Notice: create returns 201 plus a Location header; duplicates return 409; missing tasks raise instead of returning an error dict with status 200; all errors flow through one problem() helper so they share a shape.",
          "source": "from uuid import uuid4\nfrom fastapi import FastAPI, Request, Response\nfrom fastapi.exceptions import RequestValidationError\nfrom fastapi.responses import JSONResponse\nfrom pydantic import BaseModel, Field\nfrom starlette.exceptions import HTTPException\n\napp = FastAPI()\nTASKS: dict[str, dict] = {}\n\n\nclass TaskIn(BaseModel):\n    title: str = Field(min_length=1, max_length=100)\n    assignee_id: str | None = None\n\n\ndef problem(status: int, type_: str, title: str, detail: str, **extra):\n    body = {\"type\": f\"https://api.example.com/problems/{type_}\", \"title\": title,\n            \"status\": status, \"detail\": detail, **extra}\n    return JSONResponse(body, status_code=status, media_type=\"application/problem+json\")\n\n\n@app.exception_handler(HTTPException)\nasync def http_problem(request: Request, exc: HTTPException):\n    return problem(exc.status_code, \"http-error\", \"HTTP error\", str(exc.detail))\n\n\n@app.exception_handler(RequestValidationError)\nasync def validation_problem(request: Request, exc: RequestValidationError):\n    errors = [{\"field\": \".\".join(map(str, e[\"loc\"][1:])), \"message\": e[\"msg\"]} for e in exc.errors()]\n    return problem(422, \"validation-failed\", \"Request validation failed\", \"One or more fields are invalid.\", errors=errors)\n\n\n@app.post(\"/tasks\", status_code=201)\nasync def create_task(body: TaskIn, response: Response):\n    if any(t[\"title\"] == body.title for t in TASKS.values()):\n        return problem(409, \"duplicate-title\", \"Duplicate title\", f\"A task titled {body.title!r} already exists.\")\n    task = {\"id\": str(uuid4()), **body.model_dump()}\n    TASKS[task[\"id\"]] = task\n    response.headers[\"Location\"] = f\"/tasks/{task['id']}\"\n    return task\n\n\n@app.get(\"/tasks/{task_id}\")\nasync def get_task(task_id: str):\n    if task_id not in TASKS:\n        raise HTTPException(404, \"task not found\")\n    return TASKS[task_id]\n\n\n@app.delete(\"/tasks/{task_id}\", status_code=204)\nasync def delete_task(task_id: str):\n    TASKS.pop(task_id, None)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it with the packages from the pip line below, then probe each status code. Save the file as rest_app.py first.",
          "source": "python3 -m venv .venv && . .venv/bin/activate\npip install fastapi uvicorn httpx pyjwt redis pytest\nuvicorn rest_app:app --port 8101 &\ncurl -si -X POST localhost:8101/tasks -H 'content-type: application/json' -d '{\"title\":\"write docs\"}'\ncurl -si -X POST localhost:8101/tasks -H 'content-type: application/json' -d '{\"title\":\"write docs\"}'\ncurl -si -X POST localhost:8101/tasks -H 'content-type: application/json' -d '{\"title\":\"\"}'\ncurl -si localhost:8101/tasks/nope"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (the task id is random, and the date and server headers were trimmed). 201 with Location, then 409 for the duplicate, 422 with a per-field error list, 404 for the unknown id. As of FastAPI 0.168.3 the default validation error body is different from this; the handler in the file replaces it.",
          "source": "HTTP/1.1 201 Created\r\ncontent-type: application/json\r\nlocation: /tasks/b4bab595-d853-4868-8560-168343e42a56\r\n\r\n{\"id\":\"b4bab595-d853-4868-8560-168343e42a56\",\"title\":\"write docs\",\"assignee_id\":null}\n---\nHTTP/1.1 409 Conflict\r\ncontent-type: application/problem+json\r\n\r\n{\"type\":\"https://api.example.com/problems/duplicate-title\",\"title\":\"Duplicate title\",\"status\":409,\"detail\":\"A task titled 'write docs' already exists.\"}\n---\nHTTP/1.1 422 Unprocessable Entity\r\ncontent-type: application/problem+json\r\n\r\n{\"type\":\"https://api.example.com/problems/validation-failed\",\"title\":\"Request validation failed\",\"status\":422,\"detail\":\"One or more fields are invalid.\",\"errors\":[{\"field\":\"title\",\"message\":\"String should have at least 1 character\"}]}\n---\nHTTP/1.1 404 Not Found\r\ncontent-type: application/problem+json\r\n\r\n{\"type\":\"https://api.example.com/problems/http-error\",\"title\":\"HTTP error\",\"status\":404,\"detail\":\"task not found\"}\n---\nHTTP/1.1 204 No Content\r\ncontent-type: application/json"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the big APIs do",
          "text": "Stripe's API reference documents that all POST requests accept an idempotency key and that GET and DELETE do not need one because they are idempotent by definition. Publishing an OpenAPI description lets SDKs and docs come from the same contract the server validates against. Generating the spec from the code (FastAPI serves it automatically at /openapi.json) beats hand-writing it, because a spec nobody checks drifts."
        }
      ]
    },
    {
      "id": "errors-versioning-protocols",
      "title": "Errors, versioning, and choosing a protocol",
      "blocks": [
        {
          "type": "p",
          "text": "Once the happy path exists, the next question is what a failure looks like. Pick one error shape and use it everywhere, including validation errors and the 500 handler. The standard one is **problem details**, RFC 9457, with the media type `application/problem+json`. It defines five members: `type` (a URI naming the class of problem), `title`, `status`, `detail` and `instance`, and it allows extension members, such as the `errors` list in the output above. The rule that makes it useful: clients branch on `type`, never on the `detail` text, because `detail` is written for humans and will be reworded. Do not leak internals on a 500. Return a generic title and a request id the user can quote, and keep the stack trace in your logs."
        },
        {
          "type": "p",
          "text": "Versioning is how you change a contract other people's code depends on. **Additive** changes (a new optional field or endpoint) are safe and need no version. **Breaking** changes (removing or renaming a field, changing a type, tightening validation) need a new version, and the best one is the one you avoid by adding a new field beside the old and deprecating the old. When you must version, the options are a URL prefix (`/v2/tasks`), a header, or a date-pinned version as Stripe does. I would start with the URL prefix: visible in logs and curl output, trivially routable, cacheable. Keep versions thin, one domain layer with v1 and v2 as serializers on top, otherwise you maintain two products. Deprecate with `Deprecation` and `Sunset` headers and log which client calls which version: a version with 3 live callers is a conversation, with 300 it is a project."
        },
        {
          "type": "p",
          "text": "Protocol choice follows from who the callers are. **REST over JSON** is the default for public APIs because every language and tool speaks it. **gRPC** gives a strict contract in Protocol Buffers, generated clients, HTTP/2 multiplexing, deadlines and streaming, which fits service-to-service calls inside your own network. Its costs are real: browsers cannot call it directly without a proxy, debugging needs special tools, and long-lived HTTP/2 connections defeat naive load balancing because all requests from one client stick to one backend until you use a gRPC-aware balancer. **GraphQL** lets each client ask for exactly the fields it needs, which pays off when a mobile app and a dashboard want different slices of the same data. The price is moved complexity: query cost limits, caching that no longer maps to URLs, and the N+1 query problem."
        },
        {
          "type": "p",
          "text": "The N+1 problem hides in every nested resolver. A list of 50 tasks each resolving its assignee with its own query produces 51 round trips. The fix is a batching loader: collect the keys requested in one tick, issue one `IN` query, and give each caller its own row. The subtle rule is that results must line up with the requested keys, not with the order the database returned rows, and missing ids must become `None` rather than shifting everything after them."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The N+1 shape and its batched fix over SQLite. Notice the dict keyed by id: it is what keeps results aligned with the requested keys even though SQL gives no ordering promise.",
          "source": "import sqlite3\n\ndb = sqlite3.connect(\":memory:\")\ndb.executescript(\"\"\"\nCREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);\nCREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT, assignee_id INTEGER);\n\"\"\")\ndb.executemany(\"INSERT INTO users VALUES (:id, :name)\", [dict(id=i, name=f\"user {i}\") for i in range(1, 21)])\ndb.executemany(\"INSERT INTO tasks VALUES (:id, :title, :assignee)\", [dict(id=i, title=f\"task {i}\", assignee=i % 20 + 1) for i in range(1, 51)])\n\nqueries = 0\ndef q(sql, args=None):\n    global queries\n    queries += 1\n    return db.execute(sql, args or {}).fetchall()\n\ntasks = q(\"SELECT id, title, assignee_id FROM tasks LIMIT 50\")\nfor _, _, assignee_id in tasks:                       # one query per task: the N+1\n    q(\"SELECT name FROM users WHERE id = :id\", {\"id\": assignee_id})\nprint(\"per-field resolver:\", queries, \"queries\")\n\nqueries = 0\ntasks = q(\"SELECT id, title, assignee_id FROM tasks LIMIT 50\")\nids = sorted({t[2] for t in tasks})\nnames_sql = \",\".join(f\":k{n}\" for n in range(len(ids)))\nrows = q(f\"SELECT id, name FROM users WHERE id IN ({names_sql})\", {f\"k{n}\": i for n, i in enumerate(ids)})\nby_id = dict(rows)                                    # map by id: SQL returns rows in any order and omits missing ids\nnames = [by_id.get(t[2]) for t in tasks]              # result list aligned with the requested keys\nprint(\"batched loader    :\", queries, \"queries\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output: 51 queries become 2. Counting queries per request is the cheapest N+1 detector you can build.",
          "source": "per-field resolver: 51 queries\nbatched loader    : 2 queries"
        }
      ]
    },
    {
      "id": "pagination",
      "title": "Pagination: why offset breaks and keyset holds",
      "blocks": [
        {
          "type": "p",
          "text": "Every list endpoint needs pagination on day one. The simplest scheme is `LIMIT 20 OFFSET n`, and it has two failures you should be able to explain. Cost: to return rows 800,000 to 800,019 the database produces the first 800,000 in order and discards them, so work grows linearly with the page number and no index fixes that. Correctness: if a row is inserted ahead of the client's position between two requests, everything shifts by one and the last row of page 1 reappears at the top of page 2; a delete causes a skipped row."
        },
        {
          "type": "p",
          "text": "**Keyset pagination**, also called cursor or seek pagination, fixes both by remembering where the client stopped instead of how many rows it skipped. The cursor carries the sort key of the last row returned, and the next query asks for rows strictly after it: `WHERE (created_at, id) < (:c, :i) ORDER BY created_at DESC, id DESC LIMIT 20`. The row-value comparison lets the database seek straight into a composite index, so page 40,000 costs the same as page 1, and an insert at the head of the list cannot shift the window because the window is defined by a key, not a position."
        },
        {
          "type": "p",
          "text": "Three details make or break it. The sort key must be unique, so add the primary key as a tiebreaker: created_at alone is not unique, and a strict less-than on a tied timestamp silently skips every remaining row sharing it (Lab 1 reproduces this). The index must match the sort: `(tenant_id, created_at DESC, id DESC)`. And the cursor should be opaque, a base64 blob of the key values, so its contents can change later. Fetch `limit + 1` rows and drop the extra: if you got it, there is a next page, and no count query is needed. The trade-offs: clients cannot jump to page 500, and an exact total is expensive, so offer an approximate count or none. Offset is still fine for small, slow-changing admin tables."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The experiment: one million rows with ten sharing each timestamp, then the same position read both ways. Run it against a throwaway Postgres 16 container (docker run -d --name pg -e POSTGRES_PASSWORD=lab -p 55432:5432 postgres:16-alpine) and pipe the file into psql inside it.",
          "source": "DROP TABLE IF EXISTS tasks;\nCREATE TABLE tasks (\n  id bigserial PRIMARY KEY,\n  tenant_id int NOT NULL,\n  title text NOT NULL,\n  created_at timestamptz NOT NULL\n);\n-- 1,000,000 rows, 10 rows share every created_at second to force ties\nINSERT INTO tasks (tenant_id, title, created_at)\nSELECT 1, 'task ' || g, timestamptz '2026-01-01' + (g / 10) * interval '1 second'\nFROM generate_series(1, 1000000) g;\nCREATE INDEX idx_tasks_tenant_created_id ON tasks (tenant_id, created_at DESC, id DESC);\nANALYZE tasks;\n\n\\echo '--- offset: OFFSET 800000, LIMIT 20'\nEXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, BUFFERS OFF)\nSELECT id, title FROM tasks WHERE tenant_id = 1 ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 800000;\n\n\\echo '--- keyset: same position, cursor from the last row of the previous page'\nSELECT created_at AS c, id AS i FROM tasks WHERE tenant_id = 1 ORDER BY created_at DESC, id DESC LIMIT 1 OFFSET 799999 \\gset\nEXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, BUFFERS OFF)\nSELECT id, title FROM tasks WHERE tenant_id = 1 AND (created_at, id) < (:'c', :i)\nORDER BY created_at DESC, id DESC LIMIT 20;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from Postgres 16.15. Offset reads 800,020 rows from the index to return 20, and the keyset plan reads exactly 20. The timings are machine-dependent (this laptop; a second run of the offset query gave a different number), but the ratio of rows read is not.",
          "source": "--- offset: OFFSET 800000, LIMIT 20\n                                        QUERY PLAN                                        \n------------------------------------------------------------------------------------------\n Limit (actual rows=20 loops=1)\n   ->  Index Scan using idx_tasks_tenant_created_id on tasks (actual rows=800020 loops=1)\n         Index Cond: (tenant_id = 1)\n Planning Time: 1.396 ms\n Execution Time: 243.660 ms\n(5 rows)\n\n--- keyset: same position, cursor from the last row of the previous page\n                                                            QUERY PLAN                                                             \n-----------------------------------------------------------------------------------------------------------------------------------\n Limit (actual rows=20 loops=1)\n   ->  Index Scan using idx_tasks_tenant_created_id on tasks (actual rows=20 loops=1)\n         Index Cond: ((tenant_id = 1) AND (ROW(created_at, id) < ROW('2026-01-01 05:33:20+00'::timestamp with time zone, 200001)))\n Planning Time: 0.102 ms\n Execution Time: 0.129 ms\n(5 rows)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what page 4,000 costs",
          "text": "Page size 20, so page 4,000 starts at offset (4,000 - 1) x 20 = 79,980. At a few hundred nanoseconds per index entry visited, offset 79,980 is tens of milliseconds, and the same query on a 10-million-row tenant at page 400,000 reads 8 million entries. Keyset reads 21 rows for either, which is where the 20 + 1 in LIMIT 21 comes from. The experiment above uses offset 800,000 and shows rows read of 800,020 versus 20, a ratio of 40,001 to 1."
        }
      ]
    },
    {
      "id": "authentication",
      "title": "Authentication: sessions, JWTs, OAuth2 with PKCE",
      "blocks": [
        {
          "type": "p",
          "text": "Authentication answers who is calling; authorization (next section) answers what they may do. Keep them as separate layers in code, because they change for different reasons. There are two mainstream designs for proving identity on each request. A **server-side session** gives the client an opaque random id, usually in a cookie, and the server looks it up in a store on every request. A **JWT** (JSON Web Token) is a signed bundle of claims the client presents, and any server holding the key can verify it without a lookup."
        },
        {
          "type": "p",
          "text": "The trade-off is revocation against scale. With sessions, logging a user out or banning an account is one delete, and the claims are always current, but every request costs a store read. With JWTs, verification is local and stateless, but a token stays valid until its `exp`, so you cannot revoke it on the spot, and role changes do not show up until the token is reissued. For a first-party web app I would start with sessions in an HttpOnly, Secure, SameSite cookie, because instant revocation is worth one Redis read. JWTs earn their keep when many independent services must verify identity without calling a central store, and then the standard compromise applies: a short-lived access token (minutes), plus a refresh token that is stored server-side and can be revoked."
        },
        {
          "type": "p",
          "text": "A JWT is three base64url parts: header, payload, signature. The payload is encoded, not encrypted, so anyone holding the token can read it; never put secrets in it. Most real incidents come from verification mistakes. **Algorithm confusion**: the header says which algorithm the token claims to use, and a naive library that trusts the header can be talked into `none` (no signature at all) or into verifying an RS256 token using the public key as an HMAC secret. The rule is that the server pins the allowed algorithms and never reads them from the token. Also check `exp`, check `aud` (the token was meant for this API) and `iss` (it came from your issuer). RFC 8725 collects these as the JWT best current practice."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Issue a token, then attack it four ways. The decode call passes algorithms=[\"HS256\"] so the algorithm comes from the server. PyJWT version used: 2.15.1.",
          "source": "import base64, json, time, jwt\n\nSECRET = \"dev-only-secret-change-me-32-bytes-min\"   # real secrets come from the environment\nnow = int(time.time())\ntoken = jwt.encode({\"sub\": \"u_42\", \"tenant\": \"acme\", \"role\": \"member\", \"iat\": now, \"exp\": now + 900}, SECRET, algorithm=\"HS256\")\nheader, payload, sig = token.split(\".\")\npad = lambda s: s + \"=\" * (-len(s) % 4)\nprint(\"header :\", base64.urlsafe_b64decode(pad(header)).decode())\nprint(\"payload:\", base64.urlsafe_b64decode(pad(payload)).decode())\nprint(\"verify :\", jwt.decode(token, SECRET, algorithms=[\"HS256\"])[\"sub\"])\n\ndef attempt(label, fn):\n    try:\n        print(f\"{label:34} -> accepted: {fn()}\")\n    except jwt.PyJWTError as e:\n        print(f\"{label:34} -> rejected: {type(e).__name__}: {e}\")\n\nexpired = jwt.encode({\"sub\": \"u_42\", \"exp\": now - 10}, SECRET, algorithm=\"HS256\")\nattempt(\"expired token\", lambda: jwt.decode(expired, SECRET, algorithms=[\"HS256\"]))\n\nforged_payload = base64.urlsafe_b64encode(json.dumps({\"sub\": \"u_42\", \"tenant\": \"evil\", \"role\": \"admin\", \"exp\": now + 900}).encode()).decode().rstrip(\"=\")\nattempt(\"payload edited, old signature\", lambda: jwt.decode(f\"{header}.{forged_payload}.{sig}\", SECRET, algorithms=[\"HS256\"]))\n\nnone_header = base64.urlsafe_b64encode(b'{\"alg\":\"none\",\"typ\":\"JWT\"}').decode().rstrip(\"=\")\nattempt('alg \"none\", no signature', lambda: jwt.decode(f\"{none_header}.{forged_payload}.\", SECRET, algorithms=[\"HS256\"]))\n\nattempt(\"wrong audience required\", lambda: jwt.decode(token, SECRET, algorithms=[\"HS256\"], audience=\"billing\"))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The token is readable (payload printed in clear), every tamper is rejected with a specific exception, and the alg none token fails because it is not in the allowlist. Timestamps differ on every run.",
          "source": "header : {\"alg\":\"HS256\",\"typ\":\"JWT\"}\npayload: {\"sub\":\"u_42\",\"tenant\":\"acme\",\"role\":\"member\",\"iat\":1797700454,\"exp\":1797701354}\nverify : u_42\nexpired token                      -> rejected: ExpiredSignatureError: Signature has expired\npayload edited, old signature      -> rejected: InvalidSignatureError: Signature verification failed\nalg \"none\", no signature           -> rejected: InvalidAlgorithmError: The specified alg value is not allowed\nwrong audience required            -> rejected: MissingRequiredClaimError: Token is missing the \"aud\" claim"
        },
        {
          "type": "p",
          "text": "Where the client keeps a token matters as much as its format. `localStorage` is readable by any script on the page, so one XSS bug exfiltrates every session. An HttpOnly cookie cannot be read by script but needs CSRF defences: SameSite=Lax or Strict plus a CSRF token or Origin check on state-changing requests. Refresh tokens should rotate: each use issues a new one and invalidates the old. If a consumed refresh token is presented again, somebody has a copy, so revoke the whole token family; allow a short grace window so a client retrying a lost response is not locked out."
        },
        {
          "type": "p",
          "text": "**OAuth2 authorization code with PKCE** is how a single-page or mobile app logs in through an identity provider without a client secret, since a public client cannot keep one. The app generates a random `code_verifier`, derives `code_challenge = BASE64URL(SHA256(verifier))` (method `S256`), and sends the browser to the authorize endpoint with the challenge and a random `state`. After login the provider redirects back with a one-time `code`, which the app exchanges at the token endpoint together with the original verifier; the provider hashes it and compares. An attacker who steals the code from the redirect cannot use it without the verifier. The app checks `state` on return so a forged callback cannot be injected. RFC 7636 requires a verifier of 43 to 128 unreserved characters and says `plain` should not be used where S256 is possible."
        },
        {
          "type": "p",
          "text": "**OIDC** (OpenID Connect) adds identity on top of OAuth2: request the `openid` scope and you also get an ID token, a JWT telling the app who the user is. The ID token is for the client; your API consumes the access token and validates its issuer, audience and signature against the provider's published keys. For machine callers such as a nightly sync job use the **client credentials** grant: the service authenticates as itself and receives a short-lived, minimally scoped token. Prefer workload identity or mTLS to a long-lived static secret."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The PKCE transform. The first line is the test vector from RFC 7636 Appendix B; the expected challenge is E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM.",
          "source": "import base64, hashlib, secrets\n\ndef s256(verifier: str) -> str:\n    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode(\"ascii\")).digest()).decode().rstrip(\"=\")\n\n# RFC 7636 Appendix B test vector\nprint(s256(\"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk\"))\nv = secrets.token_urlsafe(64)\nprint(len(v), \"chars:\", v[:20] + \"...\")\nprint(s256(v))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output: the RFC vector matches. A 64-byte token_urlsafe gives an 86-character verifier, inside the 43 to 128 range. The second challenge is random per run.",
          "source": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM\n86 chars: JxwwL1L5C5zNShDaiAy5...\nrn8Nj4FogVcjJLqgPyfX0u5P3_uEAOHcPNohYDvCwMQ"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: where the token guidance comes from",
          "text": "RFC 8725 (JWT best current practice) covers algorithm pinning, issuer and audience validation, and RFC 7636 itself is the source for the verifier length and the S256 transform. Both were opened while writing this guide. Section 3.1 says libraries must let the caller specify the allowed algorithms, section 2.1 describes the none and RS-to-HS attacks, and sections 3.8 and 3.9 require checking the issuer and the audience."
        }
      ]
    },
    {
      "id": "authorization-tenancy",
      "title": "Authorization and tenant isolation",
      "blocks": [
        {
          "type": "p",
          "text": "The most common serious API bug is not a broken login, it is a working login that can read someone else's data. The OWASP API Security Top 10 (2023) lists it first as broken object level authorization (BOLA, also known as IDOR). The scenario: user A of tenant acme is authenticated, calls `GET /tasks/2`, and the handler runs `SELECT ... WHERE id = 2`. Nothing in the query ties the task to A's tenant, so any logged-in user can read any task by changing the number. Authentication passed; the missing part is the object-level check."
        },
        {
          "type": "p",
          "text": "Design authorization in three layers. First, **roles** (RBAC) for coarse permissions: admins can do everything, members edit, viewers read. Second, **attributes** (ABAC) for rules a role cannot express, such as a member may edit only tasks assigned to them. Third, **tenant scoping**, which is not a role at all: every query is constrained by a tenant id taken from the verified token, never from a request parameter the client controls. Put these in one policy function that handlers call, rather than scattering `if user.role == ...` through the code, so the role-by-action matrix can be tested in one place. OWASP's guidance is to check, for every function that uses client input to reach a record, that the logged-in user may act on that record, to write tests for that check, and not to deploy changes that make them fail. Checking only that the session's user id matches an id parameter is not enough. Return 404 for objects in another tenant, not 403, so you do not confirm that the id exists."
        },
        {
          "type": "p",
          "text": "Application-level scoping depends on every developer remembering the filter on every query. A backstop in the database catches the one who forgets. Postgres **row-level security** (RLS) attaches a policy to a table: once enabled, every query on it is filtered by the policy expression, whatever the SQL says. The app sets the tenant for the current transaction with `SET LOCAL app.tenant_id = ...`; `SET LOCAL` expires at commit or rollback, which is what makes it safe under connection pooling, where the same connection serves many tenants in turn. A policy has `USING` (which existing rows are visible) and `WITH CHECK` (which rows may be written), and if only `USING` is given it is applied to writes as well. With RLS enabled and no policy, access is default-deny."
        },
        {
          "type": "p",
          "text": "Two traps. Superusers and roles with BYPASSRLS skip row security, and so do table owners unless the table uses `FORCE ROW LEVEL SECURITY`, so the application must connect as a plain role. And the policy reads a setting that may be unset: the `true` argument to `current_setting` returns NULL instead of raising, so a request that forgot to set the tenant matches nothing, which is the safe failure. Schema-per-tenant and database-per-tenant isolate harder at the price of multiplying migrations and pools."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Set up a table with RLS and an application role. Run as the postgres superuser inside the container from the pagination section.",
          "source": "CREATE ROLE app_user LOGIN PASSWORD 'lab' NOBYPASSRLS;\nDROP TABLE IF EXISTS notes;\nCREATE TABLE notes (id serial PRIMARY KEY, tenant_id text NOT NULL, body text NOT NULL);\nINSERT INTO notes (tenant_id, body) VALUES ('acme', 'acme roadmap'), ('globex', 'globex layoff plan');\nGRANT SELECT, INSERT ON notes TO app_user;\nGRANT USAGE ON SEQUENCE notes_id_seq TO app_user;\nALTER TABLE notes ENABLE ROW LEVEL SECURITY;\nCREATE POLICY tenant_isolation ON notes\n  USING (tenant_id = current_setting('app.tenant_id', true))\n  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Then connect as app_user and try to misbehave. Each statement is wrapped in a transaction so that SET LOCAL applies only inside it.",
          "source": "\\echo '--- as app_user, tenant not set (fails closed)'\nSELECT count(*) FROM notes;\n\\echo '--- as app_user, SET LOCAL app.tenant_id = acme, forgetting the WHERE clause'\nBEGIN; SET LOCAL app.tenant_id = 'acme'; SELECT * FROM notes; COMMIT;\n\\echo '--- insert for another tenant is refused by WITH CHECK'\nBEGIN; SET LOCAL app.tenant_id = 'acme'; INSERT INTO notes (tenant_id, body) VALUES ('globex', 'planted'); ROLLBACK;\n\\echo '--- the setting does not leak past the transaction'\nSELECT count(*) FROM notes;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from Postgres 16.15 (BEGIN, SET, COMMIT lines trimmed). With no tenant set the table looks empty, with tenant acme and no WHERE clause only acme rows return, a cross-tenant insert is refused, and the superuser sees both rows because it bypasses RLS.",
          "source": "--- as app_user, tenant not set (fails closed)\n count \n-------\n     0\n--- as app_user, SET LOCAL app.tenant_id = acme, forgetting the WHERE clause\n id | tenant_id |     body     \n----+-----------+--------------\n  1 | acme      | acme roadmap\n--- insert for another tenant is refused by WITH CHECK\nERROR:  new row violates row-level security policy for table \"notes\"\n--- the setting does not leak past the transaction\n count \n-------\n     0\n--- superuser bypasses RLS:\n count \n-------\n     2"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Postgres documents the bypass rules",
          "text": "The PostgreSQL 16 manual's row security chapter states that superusers and BYPASSRLS roles always bypass row security, that table owners bypass it unless the table is altered with FORCE ROW LEVEL SECURITY, and that a table with RLS enabled and no policy is default-deny. The output above is the same behaviour observed. Testing the isolation is part of the feature: Lab 4 keeps a cross-tenant test in the suite so a refactor that drops the filter fails the build."
        }
      ]
    },
    {
      "id": "python-concurrency",
      "title": "Python concurrency: the GIL, asyncio, and not blocking the loop",
      "blocks": [
        {
          "type": "p",
          "text": "Backend latency problems are usually concurrency problems in disguise, so the mental model has to be exact. CPython has a **Global Interpreter Lock** (GIL): only one thread executes Python bytecode at a time. It exists to protect the interpreter's internals, notably reference counting, and it is released while a thread waits on blocking I/O and inside many C extensions. Two consequences follow. Threads do help I/O-bound work, because while one waits on the network another runs. Threads do not speed up CPU-bound pure Python at all, because they take turns on one core."
        },
        {
          "type": "p",
          "text": "**asyncio** takes a different route: a single thread runs an event loop, and coroutines voluntarily yield at each `await`. Thousands of connections cost thousands of small objects instead of thousands of threads. The deal has a sharp edge: nothing else on that thread runs until your coroutine reaches an `await`. A synchronous call inside an `async def` handler, such as `requests.get`, `time.sleep`, a blocking database driver or a big JSON parse, freezes every request on that worker for as long as it takes. Symptoms are distinctive: unrelated endpoints slow down together, median latency looks fine, and every few minutes everything freezes for a second."
        },
        {
          "type": "table",
          "caption": "Which tool for which bottleneck",
          "head": [
            "Work",
            "Use",
            "Why"
          ],
          "rows": [
            [
              "Many concurrent network waits",
              "asyncio with async libraries (httpx.AsyncClient, asyncpg)",
              "One thread handles thousands of waits; no GIL contention."
            ],
            [
              "Blocking library you cannot replace",
              "asyncio.to_thread, or declare the FastAPI route with plain def",
              "Moves the blocking call to a worker thread; the loop stays free."
            ],
            [
              "CPU-bound Python (parsing, scoring, hashing)",
              "ProcessPoolExecutor, or a queue and a worker service",
              "Separate processes have separate GILs; arguments and results must be picklable."
            ],
            [
              "CPU-bound inside a C extension that releases the GIL",
              "Threads can work",
              "NumPy and hashlib release the GIL on large operations; measure before relying on it."
            ]
          ]
        },
        {
          "type": "p",
          "text": "FastAPI makes the choice per route. An `async def` route runs on the event loop. A plain `def` route is run in a bounded threadpool (its size is configurable), so blocking code in it does not freeze the loop, but it does consume one of those threads. Use `async def` only when everything inside awaits properly. When you cannot be sure, a plain `def` is the safer default."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A service with a loop-lag probe built in: a background task asks to sleep 50 ms and records how late it wakes, which is exactly the time the loop was stuck. Three routes wait one second three different ways.",
          "source": "import asyncio, time\nfrom contextlib import asynccontextmanager\nfrom fastapi import FastAPI\n\nlag_ms = 0.0\n\n\n@asynccontextmanager\nasync def lifespan(app: FastAPI):\n    # Loop-lag probe: ask to wake in 50 ms and record how late we actually were.\n    async def probe():\n        global lag_ms\n        while True:\n            t = time.perf_counter()\n            await asyncio.sleep(0.05)\n            lag_ms = max(0.0, (time.perf_counter() - t - 0.05) * 1000)\n    task = asyncio.create_task(probe())\n    yield\n    task.cancel()\n\n\napp = FastAPI(lifespan=lifespan)\n\n\n@app.get(\"/health\")\nasync def health():\n    return {\"ok\": True, \"loop_lag_ms\": round(lag_ms)}\n\n\n@app.get(\"/report-bad\")\nasync def report_bad():\n    time.sleep(1)                      # sync call inside async def: freezes every request on this worker\n    return {\"done\": True}\n\n\n@app.get(\"/report-thread\")\nasync def report_thread():\n    await asyncio.to_thread(time.sleep, 1)   # same wait, but off the loop thread\n    return {\"done\": True}\n\n\n@app.get(\"/report-def\")\ndef report_def():                      # plain def: FastAPI runs it in its threadpool\n    time.sleep(1)\n    return {\"done\": True}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The client: start the slow route in the background, then time ten /health calls. Run it once per route against uvicorn blocking_api:app --port 8106.",
          "source": "import sys, threading, time, httpx\n\nroute = sys.argv[1]\nthreading.Thread(target=lambda: httpx.get(f\"http://localhost:8106{route}\", timeout=10), daemon=True).start()\ntime.sleep(0.1)\nworst = 0.0\nfor _ in range(10):\n    t = time.perf_counter()\n    body = httpx.get(\"http://localhost:8106/health\", timeout=10).json()\n    worst = max(worst, time.perf_counter() - t)\n    time.sleep(0.05)\nprint(f\"{route:15} slowest /health = {worst*1000:6.0f} ms\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (timings are machine-dependent; read the ratio). The sync sleep inside async def stalls an unrelated /health for about the full second. The to_thread and plain def versions do not. In production, expose the lag number as a gauge and alert on it.",
          "source": "/report-bad     slowest /health =    957 ms\n/report-thread  slowest /health =     59 ms\n/report-def     slowest /health =    158 ms"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "CPU-bound versus I/O-bound under threads and processes. The sleep stands in for a network call and releases the GIL.",
          "source": "import time, os\nfrom concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor\n\ndef cpu(n=3_000_000):                  # pure-Python loop: holds the GIL the whole time\n    s = 0\n    for i in range(n):\n        s += i * i\n    return s\n\ndef io(_):                             # blocking wait: releases the GIL while sleeping\n    time.sleep(0.5)\n\ndef timed(label, fn):\n    t = time.perf_counter(); fn(); print(f\"{label:34} {time.perf_counter() - t:5.2f} s\")\n\nif __name__ == \"__main__\":\n    print(\"cores:\", os.cpu_count())\n    timed(\"CPU x4, sequential\", lambda: [cpu() for _ in range(4)])\n    timed(\"CPU x4, 4 threads\", lambda: list(ThreadPoolExecutor(4).map(lambda _: cpu(), range(4))))\n    timed(\"CPU x4, 4 processes\", lambda: list(ProcessPoolExecutor(4).map(cpu, [3_000_000] * 4)))\n    timed(\"sleep 0.5 s x4, sequential\", lambda: [io(0) for _ in range(4)])\n    timed(\"sleep 0.5 s x4, 4 threads\", lambda: list(ThreadPoolExecutor(4).map(io, range(4))))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output on an 8-core Apple laptop. Four CPU tasks: sequential 1.22 s, threads 1.49 s, processes 0.74 s. Four 0.5 s sleeps: sequential 2.01 s, threads 0.51 s. Absolute numbers will differ on your machine; the shape will not.",
          "source": "cores: 8\nCPU x4, sequential                  1.22 s\nCPU x4, 4 threads                   1.49 s\nCPU x4, 4 processes                 0.74 s\nsleep 0.5 s x4, sequential          2.01 s\nsleep 0.5 s x4, 4 threads           0.51 s"
        },
        {
          "type": "p",
          "text": "**Sizing workers.** A Uvicorn or Gunicorn worker is a separate process with its own interpreter, its own event loop and its own copy of every pool. One worker uses about one core, so start near one worker per vCPU, load test, and adjust. The alternative on Kubernetes is one worker per container and scaling with replicas, which gives cleaner CPU limits and simpler health semantics. The number that surprises people is database connections, because the multiplication is silent."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: workers and the Postgres connection limit",
          "text": "A pod has 4 vCPU, so 4 workers. Each worker has a connection pool of 10. One pod holds 4 x 10 = 40 connections. The service autoscales to 6 replicas: 6 x 40 = 240 connections. a stock Postgres is commonly configured with max_connections = 100 (managed services set their own; check yours with SHOW max_connections), so the 3rd replica already exceeds it and new connections are refused. Fixes, in order of preference: shrink the pool, because an async service with 4 vCPU rarely needs more than 5 to 10 per worker; put PgBouncer in front in transaction mode so many client connections share few server connections; raise max_connections only after that, since each backend costs memory. Verify with `SELECT count(*) FROM pg_stat_activity GROUP BY usename`."
        }
      ]
    },
    {
      "id": "node-event-loop",
      "title": "Node.js: one thread, the libuv pool, and streams",
      "blocks": [
        {
          "type": "p",
          "text": "Node runs your JavaScript on a single thread, driving a loop that processes callbacks in phases (timers, I/O polling, `setImmediate`, close callbacks). Between callbacks it drains `process.nextTick` and the promise microtask queue, and a loop of microtasks that keeps scheduling more microtasks can starve I/O just as a long synchronous function does. The thread is not the whole story: network I/O is handled by the operating system's non-blocking facilities (epoll, kqueue), but some operations have no non-blocking OS version, so libuv runs them on a **threadpool**. As the Node guide on blocking the event loop lists, that covers most `fs` calls, `dns.lookup`, and the async forms of `crypto.pbkdf2`, `crypto.scrypt`, `crypto.randomBytes` and zlib. libuv's documentation gives the default size as 4, adjustable with `UV_THREADPOOL_SIZE`, with a maximum of 1024."
        },
        {
          "type": "p",
          "text": "The failure mode is the mirror image of Python's. Any CPU-heavy synchronous code on the main thread stops every request: a `pbkdf2Sync` in a login handler, `JSON.parse` on a 50 MB body, a regex with catastrophic backtracking. The fixes are the async version of the API when one exists (it moves the work onto the threadpool), **worker threads** for your own CPU work (a pool, not one per request), or a separate process or service for heavy and bursty jobs. To scale across cores, run one Node process per core, or one per container with replicas. Monitor event loop delay (`perf_hooks.monitorEventLoopDelay`, or a ticker as below) the way you would monitor loop lag in Python."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "A 10 ms ticker records the worst gap between ticks while 4 password hashes run, first synchronously and then through the async API.",
          "source": "import { pbkdf2, pbkdf2Sync } from 'node:crypto'\nimport { promisify } from 'node:util'\n\nconst pbkdf2Async = promisify(pbkdf2)\nconst hash = (fn) => fn('pw', 'salt', 400_000, 64, 'sha512')\n\n// A 10 ms ticker. If the loop is free, each tick is ~10 ms after the last; the worst gap is the stall.\nlet last = performance.now()\nlet worstGap = 0\nsetInterval(() => {\n  const now = performance.now()\n  worstGap = Math.max(worstGap, now - last)\n  last = now\n}, 10)\n\nconst measure = async (label, work) => {\n  worstGap = 0\n  last = performance.now()\n  const t = performance.now()\n  await work()\n  await new Promise((r) => setTimeout(r, 50))\n  console.log(`${label.padEnd(28)} took ${(performance.now() - t).toFixed(0).padStart(4)} ms   worst ticker gap ${worstGap.toFixed(0).padStart(4)} ms`)\n}\n\nawait measure('idle', () => new Promise((r) => setTimeout(r, 300)))\nawait measure('4 x pbkdf2Sync', async () => { for (let i = 0; i < 4; i++) hash(pbkdf2Sync) })\nawait measure('4 x async pbkdf2', () => Promise.all([1, 2, 3, 4].map(() => hash(pbkdf2Async))))\nprocess.exit(0)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Node 20.20.2, 8 cores, timings machine-dependent). Synchronous hashing stalled the ticker for 922 ms, the loop was effectively dead for the whole span. The async version finished sooner (338 ms against 972 ms) because the four hashes ran in parallel on four pool threads, and the ticker never slipped more than 14 ms.",
          "source": "idle                         took  351 ms   worst ticker gap   12 ms\n4 x pbkdf2Sync               took  972 ms   worst ticker gap  922 ms\n4 x async pbkdf2             took  338 ms   worst ticker gap   14 ms"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Eight identical hashes, pool size set by environment variable.",
          "source": "import { pbkdf2 } from 'node:crypto'\n// Same 8 hashes, with the libuv threadpool at 1 thread versus the default of 4.\nconst t = Date.now()\nlet done = 0\nfor (let i = 0; i < 8; i++) pbkdf2('pw', 'salt', 400_000, 64, 'sha512', () => {\n  if (++done === 8) console.log(`UV_THREADPOOL_SIZE=${process.env.UV_THREADPOOL_SIZE || '(default)'}: 8 hashes in ${Date.now() - t} ms`)\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output: run with UV_THREADPOOL_SIZE=1, unset, and 8. About 2.1 s, 0.7 s and 0.5 s on this machine. The default of 4 sits between.",
          "source": "UV_THREADPOOL_SIZE=1: 8 hashes in 2082 ms\nUV_THREADPOOL_SIZE=(default): 8 hashes in 714 ms\nUV_THREADPOOL_SIZE=8: 8 hashes in 515 ms"
        },
        {
          "type": "p",
          "text": "**Streams and backpressure** are how you export two gigabytes without two gigabytes of memory. A readable stream produces chunks, a writable consumes them, and the writable has an internal buffer with a limit (`highWaterMark`). When the buffer is full, `write()` returns `false`, which means: stop, and wait for the `drain` event. A loop that ignores the return value keeps pushing rows into that buffer as fast as the database produces them, while a slow client drains it slowly, so the buffer becomes the whole export and the pod gets OOM-killed. `stream.pipeline` (or `pipeline` from `node:stream/promises`) connects the stages, honours backpressure between each pair, and destroys all of them if one fails or the client disconnects, which also closes the database cursor. Remember that after the first byte is sent you cannot change the status code; an error mid-stream can only abort the connection, so the client needs a way to detect truncated output, for example a trailing row count."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Same 43 MB export to a deliberately slow consumer, written two ways. The naive loop ignores the return value of write(); the pipeline version pulls rows from an async generator only as fast as the sink takes them.",
          "source": "import { Readable, Writable } from 'node:stream'\nimport { pipeline } from 'node:stream/promises'\n\nconst ROWS = 200_000\nconst rowOf = (i) => `${i},task ${i},${'x'.repeat(200)}\\n`        // ~215 bytes per row, 43 MB in total\nconst mb = () => (process.memoryUsage().rss / 1048576).toFixed(0)\n\n// A client on a slow link: takes one chunk, then needs a moment before it takes the next.\nconst slowClient = () => new Writable({\n  highWaterMark: 16 * 1024,\n  write(chunk, _enc, cb) { setImmediate(cb) },\n})\n\nasync function naive() {\n  const sink = slowClient()\n  let peak = 0\n  for (let i = 0; i < ROWS; i++) {\n    sink.write(rowOf(i))                                        // return value ignored\n    if (i % 10_000 === 0) peak = Math.max(peak, sink.writableLength)\n  }\n  peak = Math.max(peak, sink.writableLength)\n  console.log(`naive write loop     bytes queued in the stream's buffer: ${(peak / 1048576).toFixed(1)} MB   rss ${mb()} MB`)\n  sink.end()\n}\n\nasync function piped() {\n  const sink = slowClient()\n  let peak = 0\n  async function* rows() {\n    for (let i = 0; i < ROWS; i++) {\n      peak = Math.max(peak, sink.writableLength)\n      yield rowOf(i)\n    }\n  }\n  await pipeline(Readable.from(rows()), sink)\n  console.log(`pipeline             bytes queued in the stream's buffer: ${(peak / 1024).toFixed(1)} KB   rss ${mb()} MB`)\n}\n\nconst which = process.argv[2]\nif (which === 'naive') await naive()\nelse await piped()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The naive loop queued 41.7 MB, the entire payload, in the stream's buffer (process memory 124 MB); the pipeline never held more than 16.2 KB queued (55 MB, mostly the Node baseline). Run each variant in its own process, as shown: node backpressure.mjs naive, then node backpressure.mjs pipe.",
          "source": "naive write loop     bytes queued in the stream's buffer: 41.7 MB   rss 124 MB\npipeline             bytes queued in the stream's buffer: 16.2 KB   rss 55 MB"
        }
      ]
    },
    {
      "id": "fastapi-internals-testing",
      "title": "FastAPI internals and testing at the right boundaries",
      "blocks": [
        {
          "type": "p",
          "text": "FastAPI is a thin layer: Starlette handles routing and the ASGI plumbing, and Pydantic handles validation and serialization. Four mechanisms are worth knowing precisely, because they decide where your code lives. **Lifespan** is an async context manager passed to `FastAPI(lifespan=...)`: everything before `yield` runs at startup and everything after runs at shutdown, so process-wide resources (the database pool, the Redis client, the HTTP client) are created once and closed even on a clean stop. It replaces the deprecated `on_event` hooks. **Dependencies** (`Depends`) are per-request building blocks. A dependency with `yield` gives you setup and teardown around the handler, which is the right place for a session or a transaction, and dependencies compose: `current_user` depends on a token parser, `require_admin` depends on `current_user`, and the handler asks only for what it needs."
        },
        {
          "type": "p",
          "text": "**Middleware** wraps the whole request, and ordering trips people up: `add_middleware` wraps the existing stack, so the last one added is outermost and sees the request first. Put request-id assignment outermost so every log line below carries the id. **Pydantic** validation is fast (the core is Rust) but it is CPU on the event loop, once for the request model and once for the response model. Measure with a profiler before optimizing; bulk endpoints with large nested JSON are where it shows, and strict boundary validation stays."
        },
        {
          "type": "p",
          "text": "The most valuable consequence of dependencies is the test seam. `app.dependency_overrides[current_user] = lambda: fake` replaces a dependency for the duration of a test, with no change to handler code, and clearing the dict afterwards keeps the override from leaking into the next test. The script below shows lifespan, middleware order, teardown and override in one place."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Everything in one small app. Two middlewares are added in the order A then B. A yield dependency opens and closes a session. The test client runs the lifespan because it is used as a context manager.",
          "source": "from contextlib import asynccontextmanager\nfrom fastapi import Depends, FastAPI, Request\nfrom fastapi.testclient import TestClient\nfrom starlette.middleware.base import BaseHTTPMiddleware\n\nevents: list[str] = []\n\n\n@asynccontextmanager\nasync def lifespan(app: FastAPI):\n    events.append(\"lifespan: open pool\")\n    app.state.pool = {\"open\": True}\n    yield\n    app.state.pool[\"open\"] = False\n    events.append(\"lifespan: close pool\")\n\n\napp = FastAPI(lifespan=lifespan)\n\n\nclass Tag:\n    def __init__(self, name):\n        self.name = name\n\n    async def __call__(self, request: Request, call_next):\n        events.append(f\"middleware {self.name}: in\")\n        response = await call_next(request)\n        events.append(f\"middleware {self.name}: out\")\n        return response\n\n\n# add_middleware wraps the app, so the LAST one added is the OUTERMOST.\nfor name in (\"A\", \"B\"):\n    app.add_middleware(BaseHTTPMiddleware, dispatch=Tag(name))\n\n\nasync def get_session(request: Request):\n    events.append(\"dep: session open\")\n    try:\n        yield \"session\"\n    finally:\n        events.append(\"dep: session closed\")\n\n\ndef current_user():\n    return {\"id\": \"real-user\"}\n\n\n@app.get(\"/me\")\nasync def me(session=Depends(get_session), user=Depends(current_user)):\n    events.append(f\"handler: user={user['id']}\")\n    return user\n\n\nwith TestClient(app) as client:\n    print(client.get(\"/me\").json())\n    app.dependency_overrides[current_user] = lambda: {\"id\": \"test-user\"}\n    print(client.get(\"/me\").json())\n    app.dependency_overrides.clear()\nprint(\"\\n\".join(events))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (FastAPI 0.168.3, Starlette 1.11.2). B, added last, is outermost: it sees the request first and finishes last. The override swaps the user without touching the handler. In this version the yield dependency was closed after the middlewares had returned; do not build on the relative order of dependency teardown and middleware exit, as it has changed between FastAPI releases.",
          "source": "{'id': 'real-user'}\n{'id': 'test-user'}\nlifespan: open pool\nmiddleware B: in\nmiddleware A: in\ndep: session open\nhandler: user=real-user\nmiddleware A: out\nmiddleware B: out\ndep: session closed\nmiddleware B: in\nmiddleware A: in\ndep: session open\nhandler: user=test-user\nmiddleware A: out\nmiddleware B: out\ndep: session closed\nlifespan: close pool"
        },
        {
          "type": "p",
          "text": "**Testing** a service is mostly deciding what to fake. Unit tests cover pure logic with no I/O and should run in milliseconds. Integration tests run the real app against a real Postgres, started by Testcontainers or docker compose, because a mock cannot tell you that your SQL is wrong, which is precisely how a broken query reaches production in a mock-heavy suite. Keep them fast by sharing one container per session and isolating each test with a transaction rollback or a truncate. Mock only boundaries you do not own, such as the billing provider, and add a **contract test** (the OpenAPI schema, or consumer-driven contracts) so that the fake cannot drift from the real service. The right shape is a few end-to-end checks, many integration tests of endpoints, and a thin layer of unit tests for logic."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Four tests for the tenant-scoped endpoint from Lab 4. They run through FastAPI TestClient with a real signed token, so the full authentication path is exercised, and no mocks are used.",
          "source": "import time, jwt, pytest\nfrom fastapi.testclient import TestClient\nimport tenant_api\n\nSECRET = tenant_api.SECRET\n\n\ndef token(tenant, **claims):\n    return jwt.encode({\"sub\": \"u\", \"tenant\": tenant, \"exp\": int(time.time()) + 60, **claims}, SECRET, algorithm=\"HS256\")\n\n\n@pytest.fixture\ndef client():\n    return TestClient(tenant_api.app)\n\n\ndef get(client, task_id, tok=None):\n    headers = {\"Authorization\": f\"Bearer {tok}\"} if tok else {}\n    return client.get(f\"/tasks/{task_id}\", headers=headers)\n\n\ndef test_owner_can_read(client):\n    assert get(client, 1, token(\"acme\")).status_code == 200\n\n\ndef test_other_tenant_gets_404_not_the_row(client):\n    r = get(client, 2, token(\"acme\"))\n    assert r.status_code == 404 and \"globex\" not in r.text\n\n\ndef test_missing_and_expired_tokens_are_401(client):\n    assert get(client, 1).status_code == 401\n    assert get(client, 1, token(\"acme\", exp=int(time.time()) - 1)).status_code == 401\n\n\ndef test_token_signed_with_another_secret_is_401(client):\n    forged = jwt.encode({\"sub\": \"u\", \"tenant\": \"globex\", \"exp\": int(time.time()) + 60}, \"x\" * 40, algorithm=\"HS256\")\n    assert get(client, 2, forged).status_code == 401"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. With the scoped query all four pass; with the filter removed (MODE=unscoped, the bug from Lab 4) the cross-tenant test fails. A test that fails when the bug is reintroduced is the only kind worth having.",
          "source": "=== MODE=scoped\nno token    GET /tasks/1 -> 401 {\"detail\":\"bearer token required\"}\nno token    GET /tasks/2 -> 401 {\"detail\":\"bearer token required\"}\nacme token  GET /tasks/1 -> 200 {\"id\":1,\"tenant\":\"acme\",\"title\":\"acme roadmap\"}\nacme token  GET /tasks/2 -> 404 {\"detail\":\"task not found\"}\n=== MODE=unscoped\nno token    GET /tasks/1 -> 401 {\"detail\":\"bearer token required\"}\nno token    GET /tasks/2 -> 401 {\"detail\":\"bearer token required\"}\nacme token  GET /tasks/1 -> 200 {\"id\":1,\"tenant\":\"acme\",\"title\":\"acme roadmap\"}\nacme token  GET /tasks/2 -> 200 {\"id\":2,\"tenant\":\"globex\",\"title\":\"globex layoff plan\"}\n....                                                                     [100%]\n4 passed in 0.47s\n--- MODE=unscoped\nFAILED test_tenancy.py::test_other_tenant_gets_404_not_the_row - assert (200 ...\n1 failed, 3 passed in 0.49s"
        }
      ]
    },
    {
      "id": "idempotency-queues-webhooks",
      "title": "Idempotency, background work, and webhooks",
      "blocks": [
        {
          "type": "p",
          "text": "Mobile networks drop responses. The client sent `POST /tasks`, the server created the task, and the reply never arrived, so the client retries and now there are two tasks. For anything that costs money or sends mail, that is unacceptable, and the fix is a protocol: the client generates an **idempotency key** (a random UUID, one per logical operation) and sends it as a header. The server remembers the key and the result, so a retry returns the saved response instead of doing the work again. Stripe documents this design: keys up to 255 characters, saved status code and body replayed on retry, keys removed after at least 24 hours, and an error if a retry arrives with different parameters."
        },
        {
          "type": "p",
          "text": "The details that make it correct are all about concurrency. Checking for the key and storing it later is a race: two simultaneous retries both miss the check, both do the work. The key must be **claimed atomically before the work starts**, with a unique constraint (the second `INSERT` fails) or `SET NX` in Redis, recording state `in_progress`. A request arriving mid-flight gets 409 with `Retry-After`; one arriving after completion gets the stored response, flagged as a replay. Store a **fingerprint** (a hash of the body) and reject reuse with a different body, since it signals a client bug. Scope keys by tenant. Handle the crash case: if the process dies after the claim the key is stuck, so give it a lease expiry, or write the claim and the business row in one transaction. Lab 2 builds both versions."
        },
        {
          "type": "p",
          "text": "Slow work such as exports and emails should not run inside the request at all. Return **202 Accepted** with a job resource the client can poll (`GET /jobs/{id}`), put the work on a durable queue, and process it in separate workers. FastAPI's `BackgroundTasks` runs after the response in the same process, so a deploy or crash silently loses the work: fine for a cache warm-up, wrong for anything you promised. Real queues (SQS, RabbitMQ, a Postgres table with `FOR UPDATE SKIP LOCKED`) give **at-least-once** delivery, so handlers must be idempotent: dedupe on a job id. Add retries with backoff, a visibility timeout, a dead-letter queue, and alerts on queue depth and the age of the oldest message. Beware the **dual write**: saving a row and then publishing to the queue can leave a row with no job after a crash. Write the job record in the same transaction (the outbox pattern) and publish from it."
        },
        {
          "type": "p",
          "text": "**Webhooks** are the inbound version of the same problem: a provider calls your endpoint when something happens, retries until you return 2xx, and may deliver the same event twice and out of order. A safe receiver does five things. It reads the **raw body bytes** before parsing, because the signature covers the exact bytes the sender produced, and re-serializing parsed JSON changes whitespace and key order. It computes an HMAC over a timestamp plus the body and compares with `hmac.compare_digest`, a constant-time comparison, since an ordinary `==` can leak how many leading bytes matched. It rejects timestamps outside a tolerance (here 300 seconds), which blocks replay of a captured request. It dedupes on the event id with a unique constraint. It acknowledges fast, after persisting, and does the real work asynchronously. Do not rely on ordering: when an `invoice.paid` arrives before `invoice.created`, fetch the current state from the provider rather than trusting event order."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A receiver with all five defences, and a client that probes it. The body deliberately contains a double space so the re-serialization difference is real.",
          "source": "import hashlib, hmac, json, time\nfrom fastapi import FastAPI, HTTPException, Header, Request\nfrom fastapi.testclient import TestClient\n\nSECRET = b\"whsec_lab_only\"\nTOLERANCE_S = 300\nseen_event_ids: set[str] = set()      # in production: a table with a UNIQUE constraint on event_id\napp = FastAPI()\n\n\ndef sign(body: bytes, ts: int) -> str:\n    return hmac.new(SECRET, f\"{ts}.\".encode() + body, hashlib.sha256).hexdigest()\n\n\n@app.post(\"/webhooks/billing\", status_code=200)\nasync def billing(request: Request, x_timestamp: int = Header(), x_signature: str = Header()):\n    raw = await request.body()                                  # the exact bytes the sender signed\n    if abs(time.time() - x_timestamp) > TOLERANCE_S:\n        raise HTTPException(400, \"stale timestamp\")\n    if not hmac.compare_digest(sign(raw, x_timestamp), x_signature):   # constant-time compare\n        raise HTTPException(401, \"bad signature\")\n    event = json.loads(raw)\n    if event[\"id\"] in seen_event_ids:\n        return {\"status\": \"duplicate, ignored\"}\n    seen_event_ids.add(event[\"id\"])\n    return {\"status\": \"accepted\"}\n\n\nclient = TestClient(app)\nbody = b'{\"id\":\"evt_1\",  \"type\":\"invoice.paid\",\"amount\":1200}'          # note the double space: whitespace matters\nts = int(time.time())\ngood = {\"x-timestamp\": str(ts), \"x-signature\": sign(body, ts)}\nreserialized = json.dumps(json.loads(body)).encode()                    # what a \"parse then re-dump\" verifier would hash\n\ndef show(label, **kw):\n    r = client.post(\"/webhooks/billing\", **kw)\n    print(f\"{label:34} -> {r.status_code} {r.json()}\")\n\nshow(\"valid\", content=body, headers=good)\nshow(\"same event delivered again\", content=body, headers=good)\nshow(\"body tampered\", content=body.replace(b\"1200\", b\"9999\"), headers=good)\nshow(\"old timestamp, valid signature\", content=body, headers={\"x-timestamp\": str(ts - 3600), \"x-signature\": sign(body, ts - 3600)})\nprint(\"hash of raw bytes equals hash of re-serialized JSON:\", sign(body, ts) == sign(reserialized, ts))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Valid delivery accepted, the same event again ignored, a body changed after signing gets 401, and a correctly signed but old request gets 400. The last line shows why hashing a re-serialized body would reject valid events: the two digests differ.",
          "source": "valid                              -> 200 {'status': 'accepted'}\nsame event delivered again         -> 200 {'status': 'duplicate, ignored'}\nbody tampered                      -> 401 {'detail': 'bad signature'}\nold timestamp, valid signature     -> 400 {'detail': 'stale timestamp'}\nhash of raw bytes equals hash of re-serialized JSON: False"
        }
      ]
    },
    {
      "id": "outbound-robustness-rate-limits",
      "title": "Outbound robustness and rate limiting",
      "blocks": [
        {
          "type": "p",
          "text": "Your API is only as reliable as the slowest thing it calls. The classic cascade: the billing provider has a slow day, each call takes 30 seconds instead of 300 ms, your workers fill up waiting, and endpoints that never touch billing time out because no worker is free. Nothing failed outright; capacity ran out. The defences are layered. **A timeout on every outbound call**, with separate connect and read values that fit inside the caller's own deadline. **Retries only where safe** (idempotent requests, or ones carrying an idempotency key) on connection errors and 502/503/504, with exponential backoff and **jitter**, never stacked: three layers each retrying 3 times turn one failure into 27 calls. A **deadline** across the whole operation. **Circuit breakers and bulkheads**: after enough failures fail fast for a while, and give each dependency its own small pool so one cannot take all workers."
        },
        {
          "type": "p",
          "text": "Full jitter means the sleep before attempt n is a random number between 0 and min(cap, base x 2^n). The randomness matters: without it every client that failed at the same moment retries at the same moment and re-creates the spike. Verify all of this with fault injection (a proxy that adds latency or errors, or a toy server like the one below) and watch saturation metrics, not just error rates."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A toy dependency that fails twice then recovers, and one that never answers. The client uses a 0.5 s timeout, full jitter, and a 3 s overall deadline.",
          "source": "import random, time, httpx\nimport flaky\n\nflaky.start()\nBASE = \"http://127.0.0.1:8107\"\n\n\ndef get_with_retries(url, attempts=4, base=0.1, cap=1.0, deadline=3.0):\n    start = time.monotonic()\n    timeout = httpx.Timeout(connect=0.5, read=0.5, write=0.5, pool=0.5)\n    for attempt in range(1, attempts + 1):\n        try:\n            r = httpx.get(url, timeout=timeout)\n            if r.status_code not in (502, 503, 504):\n                print(f\"  attempt {attempt}: {r.status_code} after {time.monotonic() - start:.2f}s\")\n                return r\n            print(f\"  attempt {attempt}: {r.status_code}, retrying\")\n        except httpx.TimeoutException as e:\n            print(f\"  attempt {attempt}: {type(e).__name__} after {time.monotonic() - start:.2f}s, retrying\")\n        sleep = random.uniform(0, min(cap, base * 2 ** attempt))      # full jitter\n        if time.monotonic() - start + sleep > deadline:\n            break\n        time.sleep(sleep)\n    raise RuntimeError(\"gave up inside the deadline\")\n\n\nprint(\"flaky dependency, 2 failures then healthy:\")\nget_with_retries(BASE + \"/ok\")\nprint(\"hung dependency, with a 0.5 s read timeout and a 3 s deadline:\")\ntry:\n    get_with_retries(BASE + \"/hang\")\nexcept RuntimeError as e:\n    print(\"  \", e)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The toy server the client imports as flaky.py.",
          "source": "import itertools, threading, time\nfrom http.server import BaseHTTPRequestHandler, ThreadingHTTPServer\n\ncalls = itertools.count(1)\n\n\nclass Handler(BaseHTTPRequestHandler):\n    def do_GET(self):\n        n = next(calls)\n        if self.path == \"/hang\":\n            time.sleep(30)                                  # accepts the connection, never answers\n        status = 503 if n <= 2 else 200                     # first two calls fail, then it recovers\n        self.send_response(status)\n        self.end_headers()\n        self.wfile.write(b\"ok\" if status == 200 else b\"overloaded\")\n\n    def log_message(self, *a):\n        pass\n\n\ndef start(port=8107):\n    server = ThreadingHTTPServer((\"127.0.0.1\", port), Handler)\n    threading.Thread(target=server.serve_forever, daemon=True).start()\n    return server"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (the sleeps are random, so your timings will differ). The flaky dependency succeeds on attempt 3. The hung one costs four 0.5 s timeouts plus jittered sleeps and the client gives up inside its deadline instead of hanging.",
          "source": "flaky dependency, 2 failures then healthy:\n  attempt 1: 503, retrying\n  attempt 2: 503, retrying\n  attempt 3: 200 after 0.52s\nhung dependency, with a 0.5 s read timeout and a 3 s deadline:\n  attempt 1: ReadTimeout after 0.53s, retrying\n  attempt 2: ReadTimeout after 1.06s, retrying\n  attempt 3: ReadTimeout after 1.88s, retrying\n  attempt 4: ReadTimeout after 2.77s, retrying\n   gave up inside the deadline"
        },
        {
          "type": "p",
          "text": "**Rate limiting** protects you from noisy tenants and gives well-behaved clients a clear signal. Answer with **429 Too Many Requests** and a `Retry-After` header carrying seconds (or an HTTP date); well-behaved clients wait instead of hammering. The algorithms differ in how they treat bursts. A **fixed window** counter (`INCR` a key per minute) is trivial but admits double the limit across a window boundary. A **sliding window** is smoother and costs more to store. A **token bucket** holds up to `capacity` tokens and refills at a steady rate: it allows a burst up to the capacity and then enforces the average rate, which matches how real clients behave. With several API pods the state must be shared and the check must be atomic. A read followed by a write from the application is a race; a Redis Lua script runs as one step, so refill, take and answer happen with no interleaving. Key by tenant or API key, not by IP alone."
        },
        {
          "type": "p",
          "text": "Decide the failure mode before an outage decides it. If Redis is unreachable, **fail open** (allow the request) protects availability at the cost of unprotected backends for a while; **fail closed** protects the backend and takes your API down with Redis. For most APIs I would fail open with a short timeout on the Redis call and an alert, and fail closed only for endpoints where abuse is expensive, such as password login or SMS sending. Lab 3 builds the limiter, then breaks it with a read-modify-write race."
        }
      ]
    },
    {
      "id": "operating-lifecycle-observability",
      "title": "Operating it: shutdown, health, config, and observability",
      "blocks": [
        {
          "type": "p",
          "text": "Every deploy stops old instances, and a service that stops badly drops requests on every release. On Kubernetes the pod is marked for deletion, the kubelet runs any `preStop` hook, sends SIGTERM to the main process, and after `terminationGracePeriodSeconds` (30 seconds by default) sends SIGKILL; the Kubernetes pod termination documentation also states that removal from Service endpoints happens in parallel, so traffic can still arrive briefly after SIGTERM and a short `preStop` sleep buys time. A graceful handler does four things: report not-ready, stop accepting connections, wait for in-flight requests within a hard timeout shorter than the grace period, then close pools and flush telemetry. Calling `process.exit(0)` in the handler cuts requests off and shows up as 502s from the load balancer."
        },
        {
          "type": "p",
          "text": "Signals only reach your app if it is the process receiving them. In a container, the entrypoint is pid 1; a shell wrapper in `CMD my-app` form swallows SIGTERM and your app is killed after the grace period instead. Use the exec form (`CMD [\"uvicorn\", ...]`) or `exec` in the script. Uvicorn handles SIGTERM itself: it stops accepting, waits for in-flight requests, and runs the lifespan shutdown. The option `--timeout-graceful-shutdown` bounds the wait."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A route that takes three seconds, to be hit while the server is told to stop.",
          "source": "import asyncio\nfrom fastapi import FastAPI\n\napp = FastAPI()\n\n\n@app.get(\"/slow\")\nasync def slow():\n    await asyncio.sleep(3)\n    return {\"finished\": True}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The harness: start uvicorn, send a request, signal the server one second in, and print what the client saw plus the server log. Run it as ./drive.sh TERM and ./drive.sh KILL from the directory holding slow_api.py.",
          "source": "#!/usr/bin/env bash\n# usage: drive.sh TERM|KILL\nSIG=$1\n../../v/bin/uvicorn slow_api:app --port 8108 --log-level info --timeout-graceful-shutdown 10 > server.log 2>&1 &\nPID=$!\nsleep 2\ncurl -s -m 10 -w \"client saw: HTTP %{http_code}\\n\" localhost:8108/slow &\nsleep 1\necho \"sending SIG$SIG to uvicorn while the request is in flight\"\nkill -$SIG $PID\nwait %2 2>/dev/null\nsleep 1\necho \"--- server log\"; grep -v \"Started server process\\|Waiting for application\\|Application startup\\|Uvicorn running\" server.log"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Uvicorn 0.57.0). On SIGTERM the in-flight request completes with a 200 and the server then exits; on SIGKILL the client gets HTTP 000, a reset connection, which a load balancer reports as a 502.",
          "source": "sending SIGTERM to uvicorn while the request is in flight\n{\"finished\":true}client saw: HTTP 200\n--- server log\nINFO:     Shutting down\nINFO:     Waiting for connections to close. (CTRL+C to force quit)\nINFO:     127.0.0.1:64125 - \"GET /slow HTTP/1.1\" 200 OK\nINFO:     Application shutdown complete.\nINFO:     Finished server process [88680]\n\nsending SIGKILL to uvicorn while the request is in flight\nclient saw: HTTP 000\n--- server log"
        },
        {
          "type": "p",
          "text": "**Health checks** split in two. **Liveness** answers: is the process stuck beyond recovery, restart it. Keep it cheap and independent of dependencies, because a liveness probe that checks the database turns a database blip into a restart storm of every pod at once. **Readiness** answers: should this pod receive traffic now. It is the right place to check the dependencies the pod needs to serve, and failing it removes the pod from rotation without restarting it. During shutdown, readiness goes false first. A third probe, startup, gives slow-booting apps time before liveness begins."
        },
        {
          "type": "p",
          "text": "**Configuration** comes from the environment (twelve-factor), validated at startup so a missing value fails the deploy rather than the first request. `pydantic-settings` does this in a few lines, with types: a missing `DATABASE_URL` or a non-numeric pool size stops the process immediately with a precise message. Secrets stay in the environment or a secret store, never in code, logs or images."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A typed settings class with an env prefix.",
          "source": "from pydantic import PostgresDsn\nfrom pydantic_settings import BaseSettings, SettingsConfigDict\n\nclass Settings(BaseSettings):\n    model_config = SettingsConfigDict(env_prefix=\"TASKAPI_\")\n    database_url: PostgresDsn\n    db_pool_size: int = 5\n\ntry:\n    Settings()\nexcept Exception as e:\n    print(type(e).__name__, \"at startup:\\n\", e)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (pydantic-settings 2.16.4). First run: no environment at all. Second run: a URL but a pool size of \"many\". Both fail at startup, before any request.",
          "source": "ValidationError at startup:\n 1 validation error for Settings\ndatabase_url\n  Field required [type=missing, input_value={}, input_type=dict]\n    For further information visit https://errors.pydantic.dev/2.14/v/missing\n 1 validation error for Settings\ndb_pool_size\n  Input should be a valid integer, unable to parse string as an integer [type=int_parsing, input_value='many', input_type=str]\n    For further information visit https://errors.pydantic.dev/2.14/v/int_parsing"
        },
        {
          "type": "p",
          "text": "**Observability** is what makes the next incident take minutes. Instrument the four golden signals per route: rate, errors, duration, and saturation (pool wait time, in-flight requests, event-loop lag, queue depth, dependency latency). Use histograms for latency so you can compute p50/p99 across instances, never averages. The cardinality rule is the one people learn the hard way: **label metrics by the matched route template** (`/tasks/{task_id}`), never the raw path. Each distinct label value is a separate time series, and a histogram multiplies that by its bucket count, so a user id in a label creates millions of series and takes down your metrics backend. Logs should be structured JSON with a request id, and the id should be returned to the client in a header and propagated to downstream calls, so one failing request can be found across services. Traces give the per-request breakdown."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Middleware that assigns a request id, records Prometheus counters and histograms by route template, and writes one JSON log line per request. prometheus-client 0.27.0.",
          "source": "import json, logging, time, uuid\nfrom fastapi import FastAPI, Request, Response\nfrom prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest\n\nREQUESTS = Counter(\"http_requests_total\", \"Requests\", [\"method\", \"route\", \"status\"])\nLATENCY = Histogram(\"http_request_duration_seconds\", \"Latency\", [\"route\"], buckets=(0.01, 0.05, 0.1, 0.5, 1, 5))\nlog = logging.getLogger(\"api\")\nlogging.basicConfig(level=logging.INFO, format=\"%(message)s\")\napp = FastAPI()\n\n\n@app.middleware(\"http\")\nasync def observe(request: Request, call_next):\n    request_id = request.headers.get(\"x-request-id\") or uuid.uuid4().hex[:12]\n    start = time.perf_counter()\n    response = await call_next(request)\n    elapsed = time.perf_counter() - start\n    route = getattr(request.scope.get(\"route\"), \"path\", \"unmatched\")      # \"/tasks/{task_id}\", not \"/tasks/42\"\n    REQUESTS.labels(request.method, route, response.status_code).inc()\n    LATENCY.labels(route).observe(elapsed)\n    response.headers[\"x-request-id\"] = request_id\n    log.info(json.dumps({\"request_id\": request_id, \"method\": request.method, \"route\": route,\n                         \"path\": request.url.path, \"status\": response.status_code, \"ms\": round(elapsed * 1000, 1)}))\n    return response\n\n\n@app.get(\"/tasks/{task_id}\")\nasync def get_task(task_id: int):\n    return {\"id\": task_id}\n\n\n@app.get(\"/metrics\")\ndef metrics():\n    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output after three requests to different task ids and one to an unknown path. Three raw paths collapsed into one series, and unmatched paths share a single bounded label rather than minting a series per attacker-chosen URL.",
          "source": "# server log (stdout of the app)\n{\"request_id\": \"8630728362aa\", \"method\": \"GET\", \"route\": \"/tasks/{task_id}\", \"path\": \"/tasks/1\", \"status\": 200, \"ms\": 0.9}\n{\"request_id\": \"fc51bbe503cd\", \"method\": \"GET\", \"route\": \"/tasks/{task_id}\", \"path\": \"/tasks/2\", \"status\": 200, \"ms\": 0.3}\n{\"request_id\": \"65ed00dcf5dd\", \"method\": \"GET\", \"route\": \"/tasks/{task_id}\", \"path\": \"/tasks/3\", \"status\": 200, \"ms\": 0.3}\n{\"request_id\": \"ccdae6d6efe6\", \"method\": \"GET\", \"route\": \"unmatched\", \"path\": \"/nope\", \"status\": 404, \"ms\": 0.3}\n\n# curl localhost:8109/metrics | grep -E '^http_requests_total|duration_seconds_count'\nhttp_requests_total{method=\"GET\",route=\"/tasks/{task_id}\",status=\"200\"} 3.0\nhttp_requests_total{method=\"GET\",route=\"unmatched\",status=\"404\"} 1.0\nhttp_request_duration_seconds_count{route=\"/tasks/{task_id}\"} 3.0\nhttp_request_duration_seconds_count{route=\"unmatched\"} 1.0"
        },
        {
          "type": "p",
          "text": "What you page on matters as much as what you collect. Page on **symptoms users feel**, ideally SLO burn rate, and send causes (CPU, one pod restarting) to dashboards and tickets. The Google SRE Workbook chapter on alerting on SLOs recommends multiwindow, multi-burn-rate alerts: the alert fires only when both a long and a short window exceed the threshold, so it catches real budget burn quickly and resets quickly. Its table for a 99.9% SLO pages at a burn rate of 14.4 over 1 hour (5 minute short window, 2% of budget) and 6 over 6 hours (30 minute short window, 5%), and files a ticket at 1 over 3 days (6 hour short window); treat them as starting points. Every page should be urgent, actionable and link to a runbook."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the burn-rate arithmetic",
          "text": "SLO 99.9% over 30 days leaves an error budget of 0.1%. A burn rate of 1 means errors arrive at exactly the rate that uses the whole budget in 30 days. At burn rate 14.4 the budget lasts 30 days / 14.4 = 2.08 days. In one hour at that rate you consume 14.4 x (1 hour / 720 hours) = 2% of the monthly budget, which is the 2% in the Google table, so it is worth a page. Check: 720 hours in 30 days; 14.4 / 720 = 0.02. Error ratio needed to trigger it: 14.4 x 0.1% = 1.44% of requests failing across the last hour and the last 5 minutes."
        }
      ]
    },
    {
      "id": "lab-1-pagination",
      "title": "Lab 1: Build a paginated feed and break it with ties and inserts",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 logistics",
          "text": "Time: 20 to 30 minutes. Needs Python 3.12 and the virtualenv from Section 1 (fastapi, uvicorn, httpx). Optional: the Postgres container from Section 3. Everything in this lab was run end to end; the outputs below are real."
        },
        {
          "type": "p",
          "text": "Goal: serve the same 100 tasks through an offset endpoint and a keyset endpoint, walk both with a client while writes happen, and see offset repeat a row and a naive keyset skip 30. You will observe the exact failure counts printed by the walker script."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory lab1 and save the two files below as feed_api.py and walk.py.",
            "Start the API in one terminal: uvicorn feed_api:app --port 8102.",
            "In a second terminal run python walk.py and read the five result lines.",
            "Open feed_api.py and find the branch guarded by the naive flag. Work out why a strict less-than on created_at alone loses rows, given that 5 tasks share each timestamp.",
            "Look at the cursor: decode one with python3 -c to see it is just base64 JSON, then decide what you would put in it if the sort order were by title.",
            "Restart the API between experiments, because the walker inserts a row that persists in memory."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The API. The data has 5 rows per timestamp on purpose. The keyset endpoint fetches limit + 1 rows to learn whether a next page exists, and the naive flag is the planted bug.",
          "source": "import base64, json, sqlite3\nfrom fastapi import FastAPI, Query\nfrom fastapi.responses import JSONResponse\n\ndb = sqlite3.connect(\":memory:\", check_same_thread=False)\ndb.execute(\"CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT, created_at INTEGER)\")\ndb.execute(\"CREATE INDEX idx_created_id ON tasks (created_at DESC, id DESC)\")\n# 100 tasks, 5 share every timestamp, newest first when sorted DESC\ndb.executemany(\"INSERT INTO tasks (title, created_at) VALUES (:title, :created_at)\",\n               [dict(title=f\"task {n}\", created_at=1000 + n // 5) for n in range(100)])\ndb.commit()\napp = FastAPI()\n\n\ndef rows_to_json(rows):\n    return [{\"id\": r[0], \"title\": r[1], \"created_at\": r[2]} for r in rows]\n\n\n@app.get(\"/offset/tasks\")\ndef offset_page(limit: int = Query(10, le=50), offset: int = 0):\n    rows = db.execute(\"SELECT id, title, created_at FROM tasks ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset\",\n                      dict(limit=limit, offset=offset)).fetchall()\n    return {\"items\": rows_to_json(rows)}\n\n\n@app.get(\"/keyset/tasks\")\ndef keyset_page(limit: int = Query(10, le=50), cursor: str | None = None, naive: bool = False):\n    sql = \"SELECT id, title, created_at FROM tasks\"\n    args: dict = {\"limit\": limit + 1}   # one extra row tells us if there is a next page\n    if cursor:\n        created_at, last_id = json.loads(base64.urlsafe_b64decode(cursor))\n        if naive:   # BUG on purpose: ties on created_at are skipped\n            sql += \" WHERE created_at < :created_at\"\n            args[\"created_at\"] = created_at\n        else:\n            sql += \" WHERE (created_at, id) < (:created_at, :last_id)\"\n            args.update(created_at=created_at, last_id=last_id)\n    sql += \" ORDER BY created_at DESC, id DESC LIMIT :limit\"\n    rows = db.execute(sql, args).fetchall()\n    page, has_more = rows[:limit], len(rows) > limit\n    next_cursor = None\n    if has_more:\n        last = page[-1]\n        next_cursor = base64.urlsafe_b64encode(json.dumps([last[2], last[0]]).encode()).decode()\n    return {\"items\": rows_to_json(page), \"next_cursor\": next_cursor}\n\n\n@app.post(\"/tasks\", status_code=201)\ndef add_task(title: str = \"new\"):\n    cur = db.execute(\"INSERT INTO tasks (title, created_at) VALUES (:title, 2000)\", dict(title=title))\n    db.commit()\n    return {\"id\": cur.lastrowid}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The walker. Page size 7 for keyset is deliberate: it does not divide evenly into groups of 5, so page boundaries fall inside a tie group.",
          "source": "import httpx\n\nc = httpx.Client(base_url=\"http://localhost:8102\")\n\n\ndef walk_offset(insert_after_page_1: bool):\n    seen, offset = [], 0\n    for page in range(1, 4):\n        items = c.get(\"/offset/tasks\", params={\"limit\": 10, \"offset\": offset}).json()[\"items\"]\n        seen += [i[\"id\"] for i in items]\n        offset += 10\n        if page == 1 and insert_after_page_1:\n            c.post(\"/tasks\", params={\"title\": \"inserted mid-scroll\"})\n    return seen\n\n\ndef walk_keyset(naive: bool, insert_after_page_1: bool):\n    seen, cursor = [], None\n    for page in range(1, 20):\n        params = {\"limit\": 7, \"naive\": naive, **({\"cursor\": cursor} if cursor else {})}\n        body = c.get(\"/keyset/tasks\", params=params).json()\n        seen += [i[\"id\"] for i in body[\"items\"]]\n        cursor = body[\"next_cursor\"]\n        if page == 1 and insert_after_page_1:\n            c.post(\"/tasks\", params={\"title\": \"inserted mid-scroll\"})\n        if not cursor:\n            break\n    return seen\n\n\ndef report(name, seen, expected_total):\n    dupes = len(seen) - len(set(seen))\n    print(f\"{name:34} rows returned={len(seen):3}  duplicates={dupes}  distinct={len(set(seen))}\")\n\n\nreport(\"offset, no writes (3 pages)\", walk_offset(False), 30)\nreport(\"keyset naive (created_at only)\", walk_keyset(True, False), 100)\nreport(\"keyset (created_at, id)\", walk_keyset(False, False), 100)\nreport(\"keyset (created_at, id) + insert\", walk_keyset(False, True), 100)\nreport(\"offset, 1 insert after page 1\", walk_offset(True), 30)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output from a fresh server. Offset with no writes is fine. The naive keyset returns 70 of 100 rows and loses 30 silently. The correct keyset returns all 100, and an insert in the middle of the walk does not disturb it. Offset with one insert after page 1 returns a duplicate (30 rows, 29 distinct).",
          "source": "offset, no writes (3 pages)        rows returned= 30  duplicates=0  distinct=30\nkeyset naive (created_at only)     rows returned= 70  duplicates=0  distinct=70\nkeyset (created_at, id)            rows returned=100  duplicates=0  distinct=100\nkeyset (created_at, id) + insert   rows returned=100  duplicates=0  distinct=100\noffset, 1 insert after page 1      rows returned= 30  duplicates=1  distinct=29"
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** The walker already includes the naive keyset, but make your own break: in the correct branch change the comparison to `created_at < :created_at OR id < :last_id`, restart, and run again. You should see duplicates or a wrong count, because the OR matches rows from other timestamps. The symptom is a total that is not 100 with no error anywhere. The cause is a hand-rolled version of a row comparison; Postgres and SQLite both support the row-value form `(created_at, id) < (:c, :i)`, which compares lexicographically and is correct. The fix is to use it, and to add a test with ties at the page boundary so the regression is caught."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f \"uvicorn feed_api\"\nrm -r lab1\ndocker rm -f pg 2>/dev/null   # only if you created the optional Postgres container"
        }
      ]
    },
    {
      "id": "lab-2-idempotency",
      "title": "Lab 2: Idempotency keys, and the race that duplicates a task",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 logistics",
          "text": "Time: 20 to 30 minutes. Needs the same virtualenv. SQLite only, no containers. Run end to end; outputs are real."
        },
        {
          "type": "p",
          "text": "Goal: send five simultaneous retries of one POST with the same Idempotency-Key and count the tasks created, first with a check-then-insert implementation and then with an atomic claim. You will see five tasks against one."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save idem_api.py and hammer.py in a new directory lab2.",
            "Start the check-then-insert version: MODE=naive uvicorn idem_api:app --port 8103.",
            "Run python hammer.py and note the count of task ids and the table count.",
            "Stop the server, delete the database files, and start MODE=atomic.",
            "Run python hammer.py again. Read the status mix: one 201 and four 409 responses with Retry-After.",
            "Read the last two lines of each run: a later retry replays the stored response, and the same key with a different body is refused in atomic mode."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The API. In naive mode it reads the key, does the slow work (0.3 s sleep), then writes the key, leaving a window in which every concurrent request misses. In atomic mode the PRIMARY KEY on idem.key makes the INSERT the claim, so exactly one request proceeds.",
          "source": "import hashlib, json, os, sqlite3, time\nfrom fastapi import FastAPI, Header, Request, Response\nfrom fastapi.responses import JSONResponse\n\nMODE = os.environ.get(\"MODE\", \"atomic\")          # \"naive\" or \"atomic\"\nDB = \"lab2.db\"\n\n\ndef conn():\n    c = sqlite3.connect(DB, timeout=10, isolation_level=None)\n    c.execute(\"PRAGMA journal_mode=WAL\")\n    return c\n\n\nwith conn() as c:\n    c.execute(\"CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, title TEXT)\")\n    c.execute(\"CREATE TABLE IF NOT EXISTS idem (key TEXT PRIMARY KEY, fingerprint TEXT, state TEXT, status INT, body TEXT)\")\n\napp = FastAPI()\n\n\ndef create_task(title: str) -> dict:\n    time.sleep(0.3)                               # the slow part: a payment call, an email, a big insert\n    with conn() as c:\n        cur = c.execute(\"INSERT INTO tasks (title) VALUES (:title)\", dict(title=title))\n    return {\"id\": cur.lastrowid, \"title\": title}\n\n\n@app.post(\"/tasks\", status_code=201)\ndef post_task(payload: dict, response: Response, idempotency_key: str = Header(...)):\n    fingerprint = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()\n    c = conn()\n    if MODE == \"naive\":\n        row = c.execute(\"SELECT status, body FROM idem WHERE key=:key\", dict(key=idempotency_key)).fetchone()\n        if row:\n            return JSONResponse(json.loads(row[1]), status_code=row[0], headers={\"Idempotent-Replay\": \"true\"})\n        task = create_task(payload[\"title\"])\n        c.execute(\"INSERT OR REPLACE INTO idem VALUES (:key, :fp, 'done', 201, :body)\",\n                  dict(key=idempotency_key, fp=fingerprint, body=json.dumps(task)))\n        return task\n\n    try:   # claim the key first; the PRIMARY KEY makes exactly one request win\n        c.execute(\"INSERT INTO idem (key, fingerprint, state) VALUES (:key, :fp, 'in_progress')\", dict(key=idempotency_key, fp=fingerprint))\n    except sqlite3.IntegrityError:\n        stored_fp, state, status, body = c.execute(\"SELECT fingerprint, state, status, body FROM idem WHERE key=:key\", dict(key=idempotency_key)).fetchone()\n        if stored_fp != fingerprint:\n            return JSONResponse({\"title\": \"Idempotency key reused with a different body\", \"status\": 422}, status_code=422)\n        if state == \"in_progress\":\n            return JSONResponse({\"title\": \"A request with this key is still running\", \"status\": 409}, status_code=409, headers={\"Retry-After\": \"1\"})\n        return JSONResponse(json.loads(body), status_code=status, headers={\"Idempotent-Replay\": \"true\"})\n    task = create_task(payload[\"title\"])\n    c.execute(\"UPDATE idem SET state='done', status=201, body=:body WHERE key=:key\", dict(body=json.dumps(task), key=idempotency_key))\n    return task\n\n\n@app.get(\"/count\")\ndef count():\n    return {\"tasks\": conn().execute(\"SELECT COUNT(*) FROM tasks\").fetchone()[0]}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The client fires five requests from five threads with one key, then probes the replay and the mismatch.",
          "source": "import collections, concurrent.futures as cf, httpx\n\ndef post(key, title=\"pay invoice 42\"):\n    r = httpx.post(\"http://localhost:8103/tasks\", json={\"title\": title}, headers={\"Idempotency-Key\": key}, timeout=10)\n    return r.status_code, r.headers.get(\"idempotent-replay\"), r.json().get(\"id\")\n\nwith cf.ThreadPoolExecutor(5) as pool:\n    results = list(pool.map(lambda _: post(\"key-A\"), range(5)))\nprint(\"5 concurrent retries, same key:\")\nfor (status, replay, id_), n in collections.Counter(results).items():\n    print(f\"  status={status} replay={replay} task_id={id_}  x{n}\")\nprint(\"tasks in table:\", httpx.get(\"http://localhost:8103/count\").json()[\"tasks\"])\nprint(\"later retry:      \", post(\"key-A\"))\nprint(\"same key, new body:\", post(\"key-A\", title=\"something else\"))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run each mode from a clean database. The explicit file names avoid a shell glob error on zsh.",
          "source": "rm -f lab2.db lab2.db-wal lab2.db-shm\nMODE=naive uvicorn idem_api:app --port 8103 &\npython hammer.py; kill %1\nrm -f lab2.db lab2.db-wal lab2.db-shm\nMODE=atomic uvicorn idem_api:app --port 8103 &\npython hammer.py; kill %1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output. Naive: five different task ids, five rows, and a \"replay\" afterwards that returns one of them (the damage is done). The same-key-different-body request is not detected at all in naive mode. Atomic: one task, four 409 responses telling the clients to retry, a replay on the later retry, and 422 for the changed body.",
          "source": "=== MODE=naive\n5 concurrent retries, same key:\n  status=201 replay=None task_id=3  x1\n  status=201 replay=None task_id=2  x1\n  status=201 replay=None task_id=4  x1\n  status=201 replay=None task_id=1  x1\n  status=201 replay=None task_id=5  x1\ntasks in table: 5\nlater retry:       (201, 'true', 4)\nsame key, new body: (201, 'true', 4)\n=== MODE=atomic\n5 concurrent retries, same key:\n  status=409 replay=None task_id=None  x4\n  status=201 replay=None task_id=1  x1\ntasks in table: 1\nlater retry:       (201, 'true', 1)\nsame key, new body: (422, None, None)"
        },
        {
          "type": "p",
          "text": "**Debug this.** In atomic mode, kill the server with SIGKILL while a request is in the 0.3 s sleep, restart it on the same database, and retry the same key. The symptom: every retry returns 409 forever. The cause: the claim row was committed as in_progress, the work never finished, and nothing ever expires it. Fix it by writing the claim and the task in one transaction (so a crash leaves neither), or by storing a lease timestamp on the claim and treating a claim older than the lease as abandoned. Pick the single transaction when the business write is in the same database, and the lease when the work is an external call."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f \"uvicorn idem_api\"; rm -r lab2"
        }
      ]
    },
    {
      "id": "lab-3-rate-limit",
      "title": "Lab 3: A token-bucket rate limiter in Redis, and the race that breaks it",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 logistics",
          "text": "Time: 25 to 35 minutes. Needs Docker for Redis (docker run -d --name rl-redis -p 56379:6379 redis:7-alpine) and the redis Python package. Run end to end against Redis 7; outputs are real."
        },
        {
          "type": "p",
          "text": "Goal: protect an endpoint with a per-tenant token bucket (capacity 10, refill 5 per second), fire 40 simultaneous requests, and compare an atomic Lua implementation with a read-modify-write one. You will see exactly 10 requests admitted against 39."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Start Redis and install the client: pip install redis.",
            "Save limiter_api.py and burst.py in lab3. The code expects Redis on port 56379, which matches the docker run line above.",
            "Run MODE=lua uvicorn limiter_api:app --port 8104, then python burst.py tenant-a in another terminal.",
            "Read the three lines: the burst result, the 429 with Retry-After, and the result after waiting 1.1 seconds.",
            "Restart with MODE=naive, flush Redis (docker exec rl-redis redis-cli flushall), and run python burst.py tenant-b.",
            "Compare the burst lines. Then read the Lua script and explain, line by line, why no other client can interleave between the read and the write."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The limiter as a FastAPI dependency. The Lua script refills from elapsed time using Redis TIME (so pods with skewed clocks agree), takes a token if one is there, and returns how many milliseconds until the next. Note the TTL, which lets idle tenants disappear.",
          "source": "import math, os, time\nimport redis\nfrom fastapi import Depends, FastAPI, Header, HTTPException, Request\n\nMODE = os.environ.get(\"MODE\", \"lua\")        # \"lua\" or \"naive\"\nCAPACITY, REFILL_PER_SEC = 10, 5            # burst of 10, then 5 requests per second\nr = redis.Redis(port=56379, decode_responses=True)\n\n# One round trip, one atomic step: refill, try to take a token, report how long until the next one.\nTOKEN_BUCKET = r.register_script(\"\"\"\nlocal capacity, rate = tonumber(ARGV[1]), tonumber(ARGV[2])\nlocal t = redis.call('TIME'); local now = t[1] * 1000 + math.floor(t[2] / 1000)\nlocal s = redis.call('HMGET', KEYS[1], 'tokens', 'ts')\nlocal tokens, ts = tonumber(s[1]), tonumber(s[2])\nif tokens == nil then tokens, ts = capacity, now end\ntokens = math.min(capacity, tokens + (now - ts) / 1000 * rate)\nlocal allowed, retry_ms = 0, 0\nif tokens >= 1 then tokens = tokens - 1; allowed = 1 else retry_ms = math.ceil((1 - tokens) / rate * 1000) end\nredis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)\nredis.call('PEXPIRE', KEYS[1], math.ceil(capacity / rate * 1000) * 2)\nreturn {allowed, retry_ms}\n\"\"\")\n\n\ndef take_naive(key: str):\n    # BUG on purpose: read, decide, write are three separate steps, so two clients can both read \"1 token left\".\n    # Refill is left out to keep it short; judge this mode only by the burst line.\n    tokens = float(r.hget(key, \"tokens\") or CAPACITY)\n    if tokens >= 1:\n        r.hset(key, \"tokens\", tokens - 1)\n        return 1, 0\n    return 0, 200\n\n\ndef limit(request: Request, x_tenant: str = Header(...)):\n    key = f\"rl:{x_tenant}\"\n    allowed, retry_ms = TOKEN_BUCKET(keys=[key], args=[CAPACITY, REFILL_PER_SEC]) if MODE == \"lua\" else take_naive(key)\n    if not allowed:\n        raise HTTPException(429, \"rate limit exceeded\", headers={\"Retry-After\": str(math.ceil(retry_ms / 1000))})\n\n\napp = FastAPI()\n\n\n@app.get(\"/ping\", dependencies=[Depends(limit)])\ndef ping():\n    return {\"ok\": True}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The burst client: 40 requests from 40 threads at once, then one more, then a pause and 8 sequential requests.",
          "source": "import collections, concurrent.futures as cf, sys, time, httpx\n\nc = httpx.Client(base_url=\"http://localhost:8104\", headers={\"X-Tenant\": sys.argv[1]}, limits=httpx.Limits(max_connections=60))\nwith cf.ThreadPoolExecutor(40) as pool:\n    t0 = time.time()\n    codes = list(pool.map(lambda _: c.get(\"/ping\").status_code, range(40)))\nprint(\"burst of 40 at once:\", dict(collections.Counter(codes)))\nr = c.get(\"/ping\")\nprint(\"next request:\", r.status_code, \"Retry-After =\", r.headers.get(\"retry-after\"))\ntime.sleep(1.1)\ncodes = [c.get(\"/ping\").status_code for _ in range(8)]\nprint(\"after 1.1 s, 8 sequential:\", dict(collections.Counter(codes)), \"(about 5 tokens refilled)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output. Lua: exactly 10 admitted, 30 refused, Retry-After of 1, and about 6 of 8 admitted after 1.1 s (the refill plus the in-flight timing). Naive: 39 admitted, because nearly all 40 threads read a token count above 1 before any of them wrote. The naive branch has no refill, so ignore its last line.",
          "source": "=== MODE=lua\nburst of 40 at once: {429: 30, 200: 10}\nnext request: 429 Retry-After = 1\nafter 1.1 s, 8 sequential: {200: 6, 429: 2} (about 5 tokens refilled)\n=== MODE=naive\nburst of 40 at once: {200: 39, 429: 1}\nnext request: 429 Retry-After = 1\nafter 1.1 s, 8 sequential: {429: 8} (about 5 tokens refilled)"
        },
        {
          "type": "p",
          "text": "**Break it on purpose** a second way: in the Lua script comment out the PEXPIRE line, run the burst for 1,000 distinct tenant names, and check `docker exec rl-redis redis-cli info memory`. Every tenant leaves a key forever; the symptom is a slowly growing memory graph, the cause is state without a TTL, and the fix is the expiry already in the script. Then stop Redis with `docker stop rl-redis` and call the API: this code returns a 500, which is neither fail open nor fail closed, it is an accident. Wrap the call in a short timeout and a try/except that allows the request and logs a metric, then decide per route whether that is right."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f \"uvicorn limiter_api\"; docker rm -f rl-redis; rm -r lab3"
        }
      ]
    },
    {
      "id": "lab-4-tenant-isolation",
      "title": "Lab 4: Signed tokens and tenant isolation, with a test that catches the leak",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 logistics",
          "text": "Time: 25 to 40 minutes. Needs the virtualenv (fastapi, uvicorn, httpx, pyjwt, pytest) and, for the optional RLS part, Postgres 16 in Docker. Run end to end; outputs are real."
        },
        {
          "type": "p",
          "text": "Goal: protect GET /tasks/{id} with a verified JWT, scope the query by the tenant claim, then remove the scope and watch a user of one tenant read another tenant's row. Finish by making a test fail on that leak and adding Postgres row-level security as a backstop."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save tenant_api.py, probe.py and test_tenancy.py in lab4.",
            "Run MODE=scoped uvicorn tenant_api:app --port 8105 and in another terminal python probe.py.",
            "Read the four lines: no token gives 401, the acme token reads task 1, and task 2 (globex) gives 404.",
            "Restart with MODE=unscoped and run probe.py again. Task 2 is now returned to an acme user.",
            "Run MODE=scoped python -m pytest -q test_tenancy.py, then the same with MODE=unscoped. Read which test fails.",
            "Optional: apply the RLS setup from Section 5 in the Postgres container and rerun the checks as app_user. Then try them as the postgres superuser and see the bypass."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The API. The principal dependency pins the algorithm and returns the claims; the query is scoped by the verified tenant claim, never by a client-supplied parameter. A missing header returns 401 rather than the FastAPI default 422, because the header default is an empty string.",
          "source": "import os, sqlite3, jwt\nfrom fastapi import Depends, FastAPI, Header, HTTPException\n\nSECRET = os.environ.get(\"JWT_SECRET\", \"dev-only-secret-change-me-32-bytes-min\")\nMODE = os.environ.get(\"MODE\", \"scoped\")          # \"scoped\" or \"unscoped\"\ndb = sqlite3.connect(\":memory:\", check_same_thread=False)\ndb.execute(\"CREATE TABLE tasks (id INTEGER PRIMARY KEY, tenant TEXT, title TEXT)\")\ndb.executemany(\"INSERT INTO tasks VALUES (:id, :tenant, :title)\",\n               [dict(id=1, tenant=\"acme\", title=\"acme roadmap\"), dict(id=2, tenant=\"globex\", title=\"globex layoff plan\")])\napp = FastAPI()\n\n\ndef principal(authorization: str = Header(\"\")) -> dict:\n    scheme, _, token = authorization.partition(\" \")\n    if scheme.lower() != \"bearer\":\n        raise HTTPException(401, \"bearer token required\", headers={\"WWW-Authenticate\": \"Bearer\"})\n    try:   # algorithms is pinned by the server, never read from the token header\n        return jwt.decode(token, SECRET, algorithms=[\"HS256\"])\n    except jwt.PyJWTError:\n        raise HTTPException(401, \"invalid token\", headers={\"WWW-Authenticate\": \"Bearer\"})\n\n\n@app.get(\"/tasks/{task_id}\")\ndef read_task(task_id: int, who: dict = Depends(principal)):\n    if MODE == \"scoped\":\n        row = db.execute(\"SELECT id, tenant, title FROM tasks WHERE id=:id AND tenant=:tenant\", dict(id=task_id, tenant=who[\"tenant\"])).fetchone()\n    else:\n        row = db.execute(\"SELECT id, tenant, title FROM tasks WHERE id=:id\", dict(id=task_id)).fetchone()\n    if row is None:\n        raise HTTPException(404, \"task not found\")       # 404, not 403: do not confirm the id exists in another tenant\n    return {\"id\": row[0], \"tenant\": row[1], \"title\": row[2]}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The probe signs a token for tenant acme, then asks for both tasks.",
          "source": "import time, httpx, jwt\nSECRET = \"dev-only-secret-change-me-32-bytes-min\"\ntok = jwt.encode({\"sub\": \"u_1\", \"tenant\": \"acme\", \"exp\": int(time.time()) + 600}, SECRET, algorithm=\"HS256\")\nfor label, headers in [(\"no token\", {}), (\"acme token\", {\"Authorization\": f\"Bearer {tok}\"})]:\n    for task_id in (1, 2):\n        r = httpx.get(f\"http://localhost:8105/tasks/{task_id}\", headers=headers)\n        print(f\"{label:11} GET /tasks/{task_id} -> {r.status_code} {r.text}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation, real output. Scoped: acme can read task 1 and gets 404 for task 2. Unscoped: the same token returns the globex row, including its title. Nothing in the logs distinguishes the two, which is why this bug survives code review.",
          "source": "=== MODE=scoped\nno token    GET /tasks/1 -> 401 {\"detail\":\"bearer token required\"}\nno token    GET /tasks/2 -> 401 {\"detail\":\"bearer token required\"}\nacme token  GET /tasks/1 -> 200 {\"id\":1,\"tenant\":\"acme\",\"title\":\"acme roadmap\"}\nacme token  GET /tasks/2 -> 404 {\"detail\":\"task not found\"}\n=== MODE=unscoped\nno token    GET /tasks/1 -> 401 {\"detail\":\"bearer token required\"}\nno token    GET /tasks/2 -> 401 {\"detail\":\"bearer token required\"}\nacme token  GET /tasks/1 -> 200 {\"id\":1,\"tenant\":\"acme\",\"title\":\"acme roadmap\"}\nacme token  GET /tasks/2 -> 200 {\"id\":2,\"tenant\":\"globex\",\"title\":\"globex layoff plan\"}"
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Edit tenant_api.py so the tenant comes from a query parameter instead of the token. The tests for expiry and signature still pass, and the symptom is a perfectly working authenticated API that lets any user pick their tenant. This is the class of bug that tenant-from-token prevents. Add a test that sends the parameter and asserts it is ignored, then restore the code. The takeaway is the rule from the concept section: identity comes from the verified credential, and the client supplies only the object id."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f \"uvicorn tenant_api\"; rm -r lab4\ndocker rm -f pg 2>/dev/null   # if you created the Postgres container for the RLS step"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: five failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "These scenarios are composites of failure patterns from this guide; the outputs are described, not captured from a real incident. The discipline is the same each time: read the symptom, run three cheap commands that split the hypothesis space, and only then change anything."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: every endpoint freezes together for a second or two",
          "text": "Symptom: median latency is fine, p99 spikes, unrelated routes slow at the same moment. First commands: (1) time `curl -s -o /dev/null localhost:8000/health` in a loop during a spike; if a trivial route is slow, the loop is blocked, not the database. (2) Read the loop-lag gauge from Section 6; values near the freeze length confirm it. (3) `py-spy dump --pid <worker>` shows the stack holding the thread; look for a synchronous call such as a blocking HTTP client or a sleep inside an async handler. Root cause: blocking code on the event loop. Fix: async client, asyncio.to_thread, a plain def route, or a process pool for CPU work. Prevention: a loop-lag alert."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: a burst of 502s on every deploy",
          "text": "Symptom: a few seconds of 502 from the load balancer at each rollout. First commands: (1) `kubectl rollout status deployment/api` under steady load, to correlate errors with pod turnover. (2) `kubectl describe pod <old-pod>`: exit code 137 means SIGKILL after the grace period, not a clean exit. (3) `kubectl logs <old-pod>`: look for a shutdown message, or its absence. Typical causes: a shell wrapper as pid 1 swallowed SIGTERM, the handler exits immediately, or traffic still reached a terminating pod. Fix: exec-form entrypoint, graceful drain with a timeout under terminationGracePeriodSeconds, a short preStop sleep, readiness failing first. The Section 11 harness shows the clean and the killed case."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: customers charged or created twice",
          "text": "Symptom: duplicate rows a few hundred milliseconds apart with identical payloads. First commands: (1) a query grouping by payload hash and counting duplicates within a minute; (2) grep access logs for the same Idempotency-Key, or its absence; (3) check client retry settings and the load balancer's retry-on-timeout. Keys absent means the protocol is missing; keys present and duplicated means a racy claim as in Lab 2. Fix: atomic claim with a unique constraint, fingerprint check, replay of stored responses. Prevention: a test that fires 5 parallel retries and asserts one row."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "RFC 9457: Problem Details for HTTP APIs",
      "url": "https://www.rfc-editor.org/rfc/rfc9457.html",
      "note": "Opened for the five standard members and the application/problem+json media type."
    },
    {
      "title": "RFC 9110: HTTP Semantics",
      "url": "https://www.rfc-editor.org/rfc/rfc9110.html",
      "note": "Opened, but only the opening portion was readable; the safe and idempotent method lists are standard RFC 9110 content stated from general knowledge and not re-verified against section 9.2."
    },
    {
      "title": "RFC 7636: Proof Key for Code Exchange (PKCE)",
      "url": "https://www.rfc-editor.org/rfc/rfc7636.html",
      "note": "Opened for the verifier length (43 to 128), the S256 transform, and the guidance on plain; the Appendix B test vector was run."
    },
    {
      "title": "RFC 8725: JSON Web Token Best Current Practices",
      "url": "https://www.rfc-editor.org/rfc/rfc8725.html",
      "note": "Opened for algorithm verification (3.1), the none and RS-to-HS attacks (2.1, 3.2), and issuer and audience checks (3.8, 3.9)."
    },
    {
      "title": "Stripe API: Idempotent requests",
      "url": "https://docs.stripe.com/api/idempotent_requests",
      "note": "Opened for key length (255), replay of the saved status and body, 24 hour removal, and the parameter comparison, all API v1 behaviour."
    },
    {
      "title": "PostgreSQL 16 manual: Row Security Policies",
      "url": "https://www.postgresql.org/docs/16/ddl-rowsecurity.html",
      "note": "Opened for bypass rules (superuser, BYPASSRLS, table owner and FORCE), default-deny, and USING versus WITH CHECK."
    },
    {
      "title": "OWASP API Security Top 10 2023: API1 Broken Object Level Authorization",
      "url": "https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization",
      "note": "Opened for the definition and the prevention steps quoted in Section 5."
    },
    {
      "title": "Node.js guide: Dont Block the Event Loop",
      "url": "https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop",
      "note": "Opened for which APIs run on the worker pool; it does not state the default pool size."
    },
    {
      "title": "libuv documentation: Thread pool work scheduling",
      "url": "https://docs.libuv.org/en/v1.x/threadpool.html",
      "note": "Opened for the default of 4 threads, UV_THREADPOOL_SIZE, and the maximum of 1024."
    },
    {
      "title": "Kubernetes: Termination of Pods",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/",
      "note": "Opened for the order of preStop, SIGTERM and SIGKILL, the 30 second default, and endpoint removal in parallel with shutdown."
    },
    {
      "title": "Google SRE Workbook: Alerting on SLOs",
      "url": "https://sre.google/workbook/alerting-on-slos/",
      "note": "Opened for the multiwindow, multi-burn-rate table (14.4 over 1 hour, 6 over 6 hours, 1 over 3 days for a 99.9% SLO)."
    },
    {
      "title": "Run log of this guide labs",
      "note": "Lab output was produced on an 8-core Apple laptop with Docker Desktop, Python 3.12.2, FastAPI 0.168.3, uvicorn 0.57.0, httpx 0.29.0, PyJWT 2.15.1, Node 20.20.2, Postgres 16.15 and Redis 8.2.1 client against a redis:7-alpine server. Timings vary by machine."
    }
  ]
}
