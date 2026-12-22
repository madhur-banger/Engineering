import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: "fastapi-core",
  readingMinutes: 85,
  intro:
    "FastAPI looks like magic the first week: you write a function with type hints and you get parsing, validation, docs and a JSON response. It stops looking like magic when you know the three pieces underneath. Uvicorn speaks HTTP and hands your app an ASGI call. Starlette routes it, runs middleware and owns the event loop contract. Pydantic turns raw input into typed objects and typed objects back into JSON. FastAPI is the glue that reads your function signature and wires those pieces together. This guide is a textbook chapter and a lab manual in one. Each concept section explains the mechanism and why the rules are what they are, then runs code on a real machine and pastes what came out. The five labs at the end are longer exercises where you break things on purpose: block the event loop, hit a CORS wall, leak database connections, watch gunicorn kill a worker, and let a test suite catch a leak. Every output block marked as real was produced by running it with the versions listed in the first section (FastAPI 0.168.3, Starlette 1.11.2, Pydantic 2.14.4). It does not cover GraphQL, server-sent events, OAuth providers, database migrations or Kubernetes deployment; the sources list says where to go next.",
  sections: [
    {
      id: "what-fastapi-is",
      title: "What FastAPI is, and the stack underneath it",
      blocks: [
        p("A web framework turns bytes from a socket into a call to your code, and your return value back into bytes. FastAPI's convenience is that the function signature is the contract. Given `def get_item(item_id: int, q: str | None = None)`, it reads the signature at startup and builds a plan: `item_id` comes from the path and must be an int, `q` comes from the query string and is optional. At request time it runs the plan, calls your function only if everything validated, and serialises the result. Because the plan is built once, a bad annotation or a missing package fails when the app boots, not on the first request. The same signature also feeds the OpenAPI document at `/openapi.json` that powers `/docs`: one source of truth, three uses (parse, validate, document)."),
        p("Bugs live at the seams between layers, so know who owns what."),
        code("text",
`browser / curl / another service
        |  HTTP bytes over TCP
        v
  uvicorn (or hypercorn)            speaks HTTP/1.1, parses the request line and headers,
        |                           manages sockets, keep-alive, the lifespan handshake
        |  ASGI: app(scope, receive, send)
        v
  middleware stack (Starlette)      ServerErrorMiddleware -> your middleware (CORS is
        |                           one) -> ExceptionMiddleware -> router
        v
  router -> matching route          first route whose path pattern and method match wins
        |
        v
  FastAPI request handler           resolves dependencies, extracts parameters from
        |                           path / query / header / cookie / body
        v
  Pydantic                          validate input -> 422 on failure
        |
        v
  your function                     async def: runs ON the event loop
        |                           def: runs in a worker thread
        v
  Pydantic                          validate + filter output against response_model
        |
        v
  JSON response -> back up the stack -> bytes on the socket`,
"One request, top to bottom. Failures have a home: a 422 comes from the Pydantic step on input, a 500 with ResponseValidationError from the one on output, a CORS problem from the middleware layer."),
        p("ASGI is the contract between server and app: an async callable `app(scope, receive, send)`, where `scope` describes the connection, `receive` yields incoming messages and `send` emits outgoing ones. It replaced WSGI, which cannot express WebSockets or long-lived connections. Everything in the stack speaks it, so you can call an app with no server at all."),
        code("python",
`import asyncio
from fastapi import FastAPI

app = FastAPI()

@app.get("/hello/{name}")
def hello(name: str, shout: bool = False):
    return {"hi": name.upper() if shout else name}

async def call(app, path, query=b""):
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET",
             "path": path, "raw_path": path.encode(), "query_string": query, "root_path": "",
             "scheme": "http", "headers": [(b"host", b"demo")], "server": ("demo", 80), "client": ("127.0.0.1", 1)}
    async def receive(): return {"type": "http.request", "body": b"", "more_body": False}
    async def send(message):
        print(" ", {k: v for k, v in message.items() if k != "headers"})
    await app(scope, receive, send)

print("GET /hello/ada?shout=true")
asyncio.run(call(app, "/hello/ada", b"shout=true"))`,
"Calling the app with a hand-built scope, no server involved. The app answers with exactly two messages: response start (status and headers) and response body."),
        code("text",
`GET /hello/ada?shout=true
  {'type': 'http.response.start', 'status': 200}
  {'type': 'http.response.body', 'body': b'{"hi":"ADA"}'}`,
"Real output, run with FastAPI 0.168.3 and Starlette 1.11.2. Notice that the message order matters: headers can only be added on the first message, which is why middleware that adds a header wraps send and waits for http.response.start."),
        terms([
          {
            "term": "ASGI",
            "meaning": "Asynchronous Server Gateway Interface. The async callable contract app(scope, receive, send) between an HTTP server and a Python web app. It also covers WebSockets and the lifespan startup and shutdown handshake."
          },
          {
            "term": "Uvicorn",
            "meaning": "An ASGI server. It owns the sockets and the event loop, parses HTTP and calls your app. Gunicorn can supervise several of them as worker processes."
          },
          {
            "term": "Starlette",
            "meaning": "The toolkit FastAPI is built on: routing, middleware, requests and responses, WebSockets, lifespan, TestClient. FastAPI subclasses its application and router classes."
          },
          {
            "term": "Pydantic",
            "meaning": "The validation library. You declare types; it parses and validates raw input into them (written in Rust since v2) and generates JSON Schema, which FastAPI embeds in the OpenAPI document."
          },
          {
            "term": "Path operation",
            "meaning": "FastAPI vocabulary for a function bound to a path and an HTTP method with a decorator such as @app.get(\"/items\"). Also called a route or an endpoint."
          },
          {
            "term": "Event loop",
            "meaning": "The single thread per process that runs all async def code, switching between tasks whenever one hits an await. Anything that blocks it blocks every request on that process."
          },
          {
            "term": "OpenAPI",
            "meaning": "A machine-readable description of your HTTP API (paths, parameters, schemas). FastAPI generates it from your signatures and serves it at /openapi.json."
          }
        ]),
        callout("practice", "Versions used in this guide", "Everything was run in a fresh Python 3.12.2 virtualenv with FastAPI 0.168.3, Starlette 1.11.2, Pydantic 2.14.4, pydantic-settings 2.16.4, uvicorn 0.58.0, gunicorn 27.0.1, uvicorn-worker 0.4.0, SQLAlchemy 2.1.10, asyncpg 0.32.0, PyJWT 2.15.1, python-multipart 0.0.37, httpx2 2.18.1 and pytest 9.2.0. Behaviour that depends on the version is flagged 'as of FastAPI 0.168.3'. This framework moves fast, so check release notes before trusting an older blog post."),
        callout("note", "A version detail you will hit on day one", "As of Starlette 1.11.2, importing `fastapi.testclient` with only `httpx` installed prints a deprecation warning telling you to install `httpx2`; after `pip install httpx2` it disappeared. The current FastAPI testing docs import from `httpx2`."),
      ],
    },
    {
      id: "parameters-and-routing",
      title: "Routing, parameters and the generated docs",
      blocks: [
        p("Request data arrives in five places: path, query, headers, cookies and body. FastAPI decides from the signature. A name in the path template is a path parameter; a Pydantic model is the JSON body; a plain scalar not in the path is a query parameter; anything else you state with `Path`, `Query`, `Header`, `Cookie`, `Body` or `Form`. Prefer `Annotated[int, Query(ge=1)] = 10`, which keeps the default a real default."),
        p("`Header` turns underscores into hyphens (`user_agent` reads `User-Agent`, case-insensitive) because proxies often drop underscored headers. Two body models make FastAPI expect an object keyed by parameter name. Validation runs before your function: failures return **422** with a `detail` list whose entries carry `type`, `loc` (first element says where the value was read, then the field path), `msg` and `input`. All errors are collected in one pass."),
        code("python",
`from typing import Annotated
from fastapi import FastAPI, Header, Query
from fastapi.testclient import TestClient
from pydantic import BaseModel

app = FastAPI()

class ItemIn(BaseModel):
    name: str
    price: float

@app.post("/shops/{shop_id}/items")
async def create_item(shop_id: int, item: ItemIn, dry_run: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    user_agent: Annotated[str | None, Header()] = None):
    return {"shop_id": shop_id, "dry_run": dry_run, "limit": limit, "ua": user_agent, "item": item}

@app.get("/users/{user_id}")
async def get_user(user_id: int): return {"user_id": user_id}

@app.get("/users/me")
async def get_me(): return {"user": "current"}

c = TestClient(app)
r = c.post("/shops/7/items?limit=500&dry_run=maybe", json={"name": "pen", "price": "free"})
print(r.status_code); print(r.json())
print(c.post("/shops/7/items?limit=5&dry_run=yes", json={"name": "pen", "price": "1.5"},
             headers={"user-agent": "lab"}).json())
print(c.get("/users/me").status_code, c.get("/users/me").json())
spec = c.get("/openapi.json").json()
print([(p["name"], p["in"]) for p in spec["paths"]["/shops/{shop_id}/items"]["post"]["parameters"]])`,
"Three wrong inputs in one request, then a correct one, then the route-order trap, then the contract read back from OpenAPI."),
        code("text",
`422
{'detail': [
  {'type': 'bool_parsing',   'loc': ['query', 'dry_run'], 'msg': 'Input should be a valid boolean, unable to interpret input', 'input': 'maybe'},
  {'type': 'less_than_equal','loc': ['query', 'limit'],   'msg': 'Input should be less than or equal to 100', 'input': '500', 'ctx': {'le': 100}},
  {'type': 'float_parsing',  'loc': ['body', 'price'],    'msg': 'Input should be a valid number, unable to parse string as a number', 'input': 'free'}]}
{'shop_id': 7, 'dry_run': True, 'limit': 5, 'ua': 'lab', 'item': {'name': 'pen', 'price': 1.5}}
422 {'detail': [{'type': 'int_parsing', 'loc': ['path', 'user_id'], 'msg': 'Input should be a valid integer, unable to parse string as an integer', 'input': 'me'}]}
[('shop_id', 'path'), ('dry_run', 'query'), ('limit', 'query'), ('user-agent', 'header')]`,
"Real output (formatted onto fewer lines). One request, three errors, each with its source in loc. The string yes was accepted as True by lax parsing. GET /users/me hit the /users/{user_id} route first, so the id failed to parse. The header parameter user_agent is published as user-agent."),
        p("Routes match in declaration order, so `/users/me` declared after `/users/{user_id}` loses: `user_id='me'` fails int parsing and the client sees a 422 whose `loc` starts with `path`. Declare fixed paths first. Related codes: **404** means no path matched, **405** means the path matched but not the method (`Allow` lists what works), and **307** is a redirect to the declared slash form (`redirect_slashes`). Pick one trailing-slash convention; behind a proxy, redirects can carry the wrong scheme or host."),
        p("Router prefixes stack: `APIRouter(prefix=...)` plus `include_router(prefix=...)` applies both, so set it once. To see what is served, read `app.openapi()['paths']`; as of FastAPI 0.168.3 `app.routes` holds a private `_IncludedRouter` with no `path` attribute for included routers."),
        code("python",
`from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

app = FastAPI()
router = APIRouter(prefix="/api/v1")

@router.get("/items")
def list_items(): return []

@app.get("/slash/")
def slash(): return {}

@app.post("/only-post")
def only_post(): return {}

app.include_router(router, prefix="/api/v1")      # prefix applied a second time

c = TestClient(app, follow_redirects=False)
print(sorted(p for p in app.openapi()["paths"] if p.startswith("/api")))
print(c.get("/api/v1/items").status_code, c.get("/api/v1/api/v1/items").status_code)
r = c.get("/slash"); print(r.status_code, r.headers["location"])
r = c.get("/only-post"); print(r.status_code, r.headers["allow"])`,
"Double prefix, slash redirect and method mismatch in one script. The route list comes from the OpenAPI paths because app.routes no longer holds flat routes."),
        code("text",
`['/api/v1/api/v1/items']
404 200
307 http://testserver/slash/
405 POST`,
"Real output. The route lives at /api/v1/api/v1/items, so the intended URL is a 404. The slashless call is redirected with 307. The wrong method gets 405 with Allow: POST."),
        p("`/docs`, `/redoc` and `/openapi.json` are on by default. In production set `docs_url=None`, `redoc_url=None` and `openapi_url=None`, or put them behind auth. `include_in_schema=False` only hides a route from the schema; the route is still served, so it is not access control."),
        code("python",
`from fastapi import FastAPI
from fastapi.testclient import TestClient

dev = FastAPI()


@dev.get("/public")
def public():
    return {}


@dev.get("/internal", include_in_schema=False)
def internal():
    return {}


t = TestClient(dev)
print("dev  /docs", t.get("/docs").status_code, " /openapi.json", t.get("/openapi.json").status_code,
      " schema paths", sorted(t.get("/openapi.json").json()["paths"]), " /internal", t.get("/internal").status_code)

prod = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@prod.get("/public")
def public_prod():
    return {}


t = TestClient(prod)
print("prod /docs", t.get("/docs").status_code, " /redoc", t.get("/redoc").status_code,
      " /openapi.json", t.get("/openapi.json").status_code, " /public", t.get("/public").status_code)`,
"Default app versus production app. /internal disappears from the schema but still answers; with the three URLs set to None the docs and schema return 404 while real routes keep working."),
        code("text",
`dev  /docs 200  /openapi.json 200  schema paths ['/public']  /internal 200
prod /docs 404  /redoc 404  /openapi.json 404  /public 200`,
"Real output."),
        callout("practice", "The documented layout", "The FastAPI 'Bigger Applications' pattern is one APIRouter per domain, each with its own prefix, tags and shared dependencies, and a main.py that only creates the app and includes routers. Shared concerns such as auth attach once on the router. On Monday: check `/openapi.json` after any router change and add a test that one known URL returns 200."),
      ],
    },
    {
      id: "pydantic-models",
      title: "Pydantic v2: models, validators, lax and strict, and the v1 migration",
      blocks: [
        p("Pydantic turns untrusted data plus a declared shape into a typed object or a precise error. Validation is **parsing**: compatible input is converted. That is **lax mode**, the default: `'5'` becomes `5`, `'false'` becomes `False`, an ISO string becomes a `date`. It is why query strings feed typed parameters."),
        p("Beyond type hints: `Field` carries constraints and metadata (`ge`, `min_length`, `alias`, `description`, which lands in the OpenAPI docs). `field_validator` normalises or rejects one value. `model_validator(mode='after')` checks cross-field rules and must return `self`. `computed_field` adds a derived value to dumps and the schema. Field validation runs first and the model validator only runs if every field passed, so a client can need two round trips to see all problems (the output below shows it). Aliases separate wire name from Python name; once a field has an alias, v2 accepts only the alias on input unless `populate_by_name=True`. Keep validators pure: I/O belongs in the service layer."),
        code("python",
`from datetime import date
from pydantic import BaseModel, ConfigDict, Field, ValidationError, computed_field, field_validator, model_validator

class Booking(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    guest_name: str = Field(min_length=1, alias="guestName")
    rate: float = Field(gt=0)
    check_in: date
    check_out: date

    @field_validator("guest_name")
    @classmethod
    def tidy(cls, v): return v.strip().title()

    @model_validator(mode="after")
    def dates_in_order(self):
        if self.check_out <= self.check_in:
            raise ValueError("check_out must be after check_in")
        return self

    @computed_field
    @property
    def nights(self) -> int:
        return (self.check_out - self.check_in).days

b = Booking(guestName="  ada lovelace ", rate="99.5", check_in="2026-03-01", check_out="2026-03-04")
print(b.model_dump())
print(b.model_dump(by_alias=True))
print(b.model_dump_json())
try:
    Booking(guestName="x", rate=0, check_in="2026-03-04", check_out="2026-03-01")
except ValidationError as e:
    for err in e.errors(): print(err["type"], err["loc"], err["msg"])`,
"Lax coercion (\"99.5\" to a float, ISO strings to dates), a field validator, a computed field, aliases on dump, and the field-before-model ordering."),
        code("text",
`{'guest_name': 'Ada Lovelace', 'rate': 99.5, 'check_in': datetime.date(2026, 3, 1), 'check_out': datetime.date(2026, 3, 4), 'nights': 3}
{'guestName': 'Ada Lovelace', 'rate': 99.5, 'check_in': ..., 'check_out': ..., 'nights': 3}
{"guest_name":"Ada Lovelace","rate":99.5,"check_in":"2026-03-01","check_out":"2026-03-04","nights":3}
greater_than ('rate',) Input should be greater than 0`,
"Real output, trimmed with an ellipsis. The model_dump_json call does not use the alias unless by_alias=True. The reversed-dates error is not reported because the rate error stopped validation before the after-validator ran."),
        p("**Strict mode** turns coercion off, per model (`ConfigDict(strict=True)`), per field (`Field(strict=True)`) or per call (`strict=True`). Strictness depends on input mode: for Python input it accepts essentially only the target type, for JSON input date strings are still accepted. I checked both halves, and then the FastAPI route: a strict datetime model got 422 `datetime_type` for an ISO string, so as of FastAPI 0.168.3 body validation behaves like Python-mode strictness. Path, query and header values are always text, so strict cannot apply there. Use strict per field for money and ids, and never model-wide without a request-path test containing a date."),
        code("python",
`from datetime import datetime
from typing import Optional
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, ValidationError

class M(BaseModel):
    a: int
    b: bool
print(M(a="5", b="false"))

class S(BaseModel):
    model_config = ConfigDict(strict=True)
    a: int
try: S(a="5")
except ValidationError as e: print(e.errors()[0]["type"], "-", e.errors()[0]["msg"])
print(S.model_validate_json('{"a": 5}'))

class SD(BaseModel):
    model_config = ConfigDict(strict=True)
    d: datetime
try: SD.model_validate({"d": "2026-01-01T00:00:00"})
except ValidationError as e: print("python mode:", e.errors()[0]["type"])
print("json mode:  ", SD.model_validate_json('{"d": "2026-01-01T00:00:00"}'))

app = FastAPI()
@app.post("/sd")
def sd(body: SD): return body
r = TestClient(app).post("/sd", json={"d": "2026-01-01T00:00:00"})
print("through FastAPI:", r.status_code, r.json()["detail"][0]["type"])

class Profile(BaseModel):
    name: str
    bio: Optional[str]            # v1: implied default None. v2: required
try: Profile(name="Ada")
except ValidationError as e: print(e.errors()[0]["type"], e.errors()[0]["loc"])`,
"Lax vs strict, the same strict model in Python mode, JSON mode and through a FastAPI route, and the v1-to-v2 Optional trap."),
        code("text",
`a=5 b=False
int_type - Input should be a valid integer
a=5
python mode: datetime_type
json mode:   d=datetime.datetime(2026, 1, 1, 0, 0)
through FastAPI: 422 datetime_type
missing ('bio',)`,
"Real output. The FastAPI route behaved like python mode. The last line is the migration trap: Optional[str] without a default is required in v2."),
        p("The v1-to-v2 sharp edges: `Optional[str]` without a default is now required (new 422 `missing`); `BaseSettings` moved to `pydantic-settings`; `.dict()` and `.json()` became `model_dump()` and `model_dump_json()` (old names warn); `orm_mode` became `from_attributes`; `@validator` became `@field_validator` with `@classmethod`. Run tests once with `-W error::DeprecationWarning` to find leftover shims."),
        callout("example", "Worked example: reading a validation error from the outside in", "A client gets `{'type': 'missing', 'loc': ['body', 'guestName']}`. `loc[0]` is `body`, so the value was expected in the JSON. The key is `guestName`, the alias, so the client probably sent `guest_name`. The model has `alias='guestName'` without `populate_by_name`, so only the alias is accepted and the fix is on the client; if both should work, add `populate_by_name=True`. Location, field and alias located the bug without a debugger."),
      ],
    },
    {
      id: "responses-and-errors",
      title: "Responses, response_model, status codes and one error shape",
      blocks: [
        p("`response_model` (or a return annotation, which FastAPI uses the same way; `response_model` wins if both exist) **validates** what you return, **filters** out undeclared fields, **serialises** to JSON and **documents** the shape. Filtering is the security feature: use an allow-list. Separate models for input (`UserCreate` with the plain password), storage (`UserDb` with the hash) and output (`UserOut`) cost boilerplate and pay back the first time a review catches a leak. Reusing the storage model as `response_model` leaks, because the filter allows whatever it declares; `response_model_exclude` is a deny-list that fails open when someone adds a column."),
        p("The opposite failure is data that does not match the output model, such as a NULL in a required float. That is not the client's fault: FastAPI raises `ResponseValidationError` after your function ran and the client gets a bare **500**. The server log shows a `loc` starting with `response`. Fix the model (`float | None = None`) or the data; do not catch it and return raw data."),
        code("python",
`from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

class UserDb(BaseModel):
    id: int
    email: str
    hashed_password: str

class UserOut(BaseModel):
    id: int
    email: str

class ItemOut(BaseModel):
    id: int
    price: float

app = FastAPI()
@app.get("/leak", response_model=UserDb)
def leak(): return UserDb(id=1, email="a@b.co", hashed_password="$argon2...")
@app.get("/safe", response_model=UserOut)
def safe(): return UserDb(id=1, email="a@b.co", hashed_password="$argon2...")
@app.get("/typed")
def typed() -> UserOut: return {"id": 1, "email": "x", "hashed_password": "h"}
@app.get("/item/{i}", response_model=ItemOut)
def item(i: int): return {"id": i, "price": None}

c = TestClient(app, raise_server_exceptions=False)
print(c.get("/leak").json())
print(c.get("/safe").json())
print(c.get("/typed").json())
r = c.get("/item/7"); print(r.status_code, r.text)
try: TestClient(app).get("/item/7")
except Exception as e: print(type(e).__name__, "-", str(e).splitlines()[0], str(e).splitlines()[1].strip())

def test_user_response_has_no_secrets():
    assert set(c.get("/safe").json()) == {"id", "email"}`,
"Four routes: the leaking model, the filtered one, a return-type annotation doing the same filtering, and a NULL meeting a required float. The last function is the regression test to keep: an exact key-set assertion."),
        code("text",
`{'id': 1, 'email': 'a@b.co', 'hashed_password': '$argon2...'}
{'id': 1, 'email': 'a@b.co'}
{'id': 1, 'email': 'x'}
500 Internal Server Error
ResponseValidationError - 1 validation error: {'type': 'float_type', 'loc': ('response', 'price'), 'msg': 'Input should be a valid number', 'input': None}`,
"Real output. /leak shows the hash because the output model declares it. /typed was filtered by the return annotation alone. The 500 body is plain text with no detail, which is right for clients; the loc starting with response in the server log tells you it is a data-versus-contract bug."),
        p("For errors, services raise **domain exceptions** with no HTTP knowledge, handlers registered with `@app.exception_handler` convert them in one place, and framework errors (422, unknown-route 404, 405) are reshaped to match. The format I use is **RFC 9457 problem details**, which obsoletes RFC 7807: media type `application/problem+json` and members `type` (default `about:blank`), `title`, `status`, `detail`, `instance`, plus extensions such as an error code. `status` is advisory; the status line stays authoritative."),
        p("The registration gotcha: FastAPI's `HTTPException` subclasses Starlette's, and the router raises the Starlette class for unknown routes, so a handler registered for the FastAPI class never sees the 404. Register for `starlette.exceptions.HTTPException`. Also: the keyword is `status_code`, not `status` (the wrong one raises TypeError and becomes a 500); handlers registered after the first request have no effect; and `RequestValidationError` echoes `input` back, so for login or payment routes return only `loc`, `msg` and `type`."),
        code("python",
`from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from starlette.exceptions import HTTPException as StarletteHTTPException

class DomainError(Exception):
    def __init__(self, status, title, detail):
        self.status, self.title, self.detail = status, title, detail

def problem(status, title, detail, instance):
    return JSONResponse(status_code=status, media_type="application/problem+json",
        content={"type": "about:blank", "title": title, "status": status, "detail": detail, "instance": instance})

def build(register_for):
    app = FastAPI()
    @app.exception_handler(DomainError)
    async def domain(request, exc): return problem(exc.status, exc.title, exc.detail, request.url.path)
    @app.exception_handler(register_for)
    async def http(request, exc): return problem(exc.status_code, "HTTP error", str(exc.detail), request.url.path)
    @app.get("/thing/{i}")
    def thing(i: int): raise DomainError(404, "Not Found", f"thing {i} does not exist")
    return TestClient(app)

c = build(StarletteHTTPException)
r = c.get("/thing/3"); print(r.status_code, r.headers["content-type"], r.json())
print("unknown route, Starlette handler:", c.get("/nope").json())
print("unknown route, FastAPI handler:  ", build(HTTPException).get("/nope").json())
try: HTTPException(status=404, detail="x")
except TypeError as e: print("TypeError:", e)`,
"The same app built twice: once with the handler registered on the Starlette parent class, once on the FastAPI subclass. A new TestClient per app, because handlers are fixed when the first request builds the middleware stack."),
        code("text",
`404 application/problem+json {'type': 'about:blank', 'title': 'Not Found', 'status': 404, 'detail': 'thing 3 does not exist', 'instance': '/thing/3'}
unknown route, Starlette handler: {'type': 'about:blank', 'title': 'HTTP error', 'status': 404, 'detail': 'Not Found', 'instance': '/nope'}
unknown route, FastAPI handler:   {'detail': 'Not Found'}
TypeError: HTTPException.__init__() got an unexpected keyword argument 'status'`,
"Real output. Only the Starlette registration reshapes the framework 404. Registering a handler after the first request has no effect, which I found out the hard way while testing."),
        p("Keep status codes disciplined: **201** on create, **204** on delete with no body (FastAPI sends an empty body), **401** with `WWW-Authenticate` for missing or bad credentials, **403** when the caller is known but not allowed, **409** for conflicts, **422** for validation."),
        code("python",
`from fastapi import FastAPI, HTTPException, status
from fastapi.testclient import TestClient

app = FastAPI()
ITEMS = {1: "pen"}


@app.post("/items", status_code=status.HTTP_201_CREATED)
def create():
    ITEMS[2] = "ink"
    return {"id": 2}


@app.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete(item_id: int):
    if item_id not in ITEMS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such item")
    del ITEMS[item_id]


c = TestClient(app)
r = c.post("/items")
print("POST  ", r.status_code, r.json())
r = c.delete("/items/1")
print("DELETE", r.status_code, repr(r.content))
print("DELETE again", c.delete("/items/1").status_code)`,
"Decorator status codes on create and delete, and a 404 raised through HTTPException with the right keyword."),
        code("text",
`POST   201 {'id': 2}
DELETE 204 b''
DELETE again 404`,
"Real output. The 204 response carries no body at all."),
        callout("practice", "Stripe treats the error body as part of the API", "Stripe documents an error object with a `type` (api_error, card_error, idempotency_error or invalid_request_error), a nullable `code` for errors a program can handle, a human-readable `message` and a `param` naming the offending parameter, so a form can highlight the right field. Programs read codes; people read messages. RFC 9457 is the standards-track version of the same idea. On Monday: pick one shape, register it for Starlette's HTTPException, RequestValidationError and a catch-all, and test content type and exact keys for each."),
      ],
    },
    {
      id: "dependencies-and-security",
      title: "Dependency injection, and security built on it",
      blocks: [
        p("A **dependency** is any callable declared with `Depends`. Its parameters work like an endpoint's, including further dependencies. Per request, FastAPI builds a graph, resolves leaves first, calls each callable and passes results in. Cross-cutting needs (DB session, current user, settings) are declared in the signature instead of reached for as globals, so a test can replace them."),
        p("Two rules explain most bugs. **FastAPI only resolves `Depends` when FastAPI calls your function**: calling an endpoint function directly leaves the `Depends` marker as the argument (`'Depends' object has no attribute 'query'`), so put shared logic in a plain function taking its collaborators. And **results are cached per request**: a dependency used twice runs once; `use_cache=False` opts out."),
        p("A `yield` dependency is the resource pattern: setup, injected value, cleanup in `finally`. The FastAPI docs say that for the default `scope='request'` exit code runs after the response is sent, `scope='function'` runs it before the response is sent, and `scope='lifespan'` runs it at shutdown; they give no version numbers, so test your version before touching a yielded session from a background task. For tests, `app.dependency_overrides[original] = fake` replaces by key and must be cleared in teardown; overrides for lifespan-scoped dependencies must be set before entering `with TestClient(app)`."),
        code("python",
`from typing import Annotated
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

app = FastAPI()
calls = []

def counter():
    calls.append(1)
    return len(calls)

def doubled(n: Annotated[int, Depends(counter)]):
    return n * 2

@app.get("/x")
def x(a: Annotated[int, Depends(counter)], b: Annotated[int, Depends(doubled)]):
    return {"a": a, "b": b, "calls": len(calls)}

@app.get("/nocache")
def nocache(a: Annotated[int, Depends(counter)], b: Annotated[int, Depends(counter, use_cache=False)]):
    return {"a": a, "b": b}

def get_db(): return "SESSION"

@app.get("/items")
def list_items(db: str = Depends(get_db)): return {"db": str(db)}

@app.get("/report")
def report(db: str = Depends(get_db)): return list_items()      # direct call: the bug

log = []
def dep():
    log.append("setup")
    try: yield "res"
    finally: log.append("cleanup")

@app.get("/y")
def y(d: Annotated[str, Depends(dep)]):
    log.append("endpoint"); return {"d": d}

c = TestClient(app)
print(c.get("/x").json()); calls.clear(); print(c.get("/nocache").json())
print(c.get("/report").json())
print(c.get("/y").json(), log)
app.dependency_overrides[get_db] = lambda: "FAKE"
print(c.get("/items").json())
app.dependency_overrides.clear()
print(c.get("/items").json())`,
"Per-request caching, the direct-call bug, yield ordering and overrides, in one script."),
        code("text",
`{'a': 1, 'b': 2, 'calls': 1}
{'a': 1, 'b': 2}
{'db': 'Depends(dependency=<function get_db at 0x1034cb740>, use_cache=True, scope=None, max_concurrency=None)'}
{'d': 'res'} ['setup', 'endpoint', 'cleanup']
{'db': 'FAKE'}
{'db': 'SESSION'}`,
"Real output. calls is 1 because counter ran once for the whole request. With use_cache=False the second call returns 2, which is why b became 2 in /nocache. The /report line shows the marker object where a session should be. Its repr also shows the scope field this FastAPI version added."),
        callout("example", "Worked example: why b is 2 and calls is 1", "Trace `/x`. The endpoint needs `a` (counter) and `b` (doubled); `doubled` needs `n` (counter). Counter resolves first: `calls` becomes `[1]`, the result is 1, cached. `doubled` reuses the cached 1, so `1 * 2 = 2`. The endpoint sees `a = 1`, `b = 2`, and `calls = len([1]) = 1`. With `use_cache=False` counter runs twice and `calls` ends at 2. Predicting `b = 4` assumes two separate calls."),
        p("Security is dependencies too. `OAuth2PasswordBearer(tokenUrl='token')` extracts the bearer token (missing token is a 401 with `WWW-Authenticate: Bearer`) and adds the Authorize button to `/docs`. Your `get_current_user` verifies it and every protected route depends on that."),
        p("A **JWT** is header, payload and signature in base64url. The signature gives integrity, not confidentiality: anyone can read the payload, so keep secrets out. Always pass `algorithms=[...]` to `jwt.decode`; a library that trusts the token header can be told to use `none`, and I confirmed that pinning rejects it (`InvalidAlgorithmError`). `decode` checks signature, `exp` and, with `audience`, `aud`. It cannot know the user was deactivated since issue, so keep tokens short-lived and check account state. Never leave `options={'verify_signature': False}` in a real code path."),
        p("**401** means unknown or bad credentials and carries `WWW-Authenticate`; **403** means known but not allowed. Scopes make 403 systematic: `Security(dep, scopes=[...])` is `Depends` plus required scopes, and `SecurityScopes` exposes the accumulated list inside the dependency. For machine clients an API key header with `APIKeyHeader` is simplest: store only a hash, hash the candidate, and compare with `secrets.compare_digest`, which runs in time independent of where the first difference is. For passwords the FastAPI tutorial recommends Argon2 through `pwdlib` and verifies against a dummy hash when the user does not exist, so timing does not reveal valid usernames."),
        code("python",
`import base64, json, secrets, time
from typing import Annotated
import jwt
from fastapi import Depends, FastAPI, HTTPException, Security
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm, SecurityScopes
from fastapi.testclient import TestClient

SECRET = "dev-only-secret-at-least-32-bytes-long!!"
app = FastAPI()
oauth2 = OAuth2PasswordBearer(tokenUrl="token", scopes={"items:read": "read items"})
USERS = {"ada": {"password": "pw", "active": True}}

def make(sub, scopes="items:read", ttl=60):
    claims = {"sub": sub, "exp": int(time.time()) + ttl, "aud": "my-api", "scope": scopes}
    return jwt.encode(claims, SECRET, algorithm="HS256")

@app.post("/token")
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    user = USERS.get(form.username)
    if not user or not secrets.compare_digest(user["password"], form.password):
        raise HTTPException(401, "Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    return {"access_token": make(form.username), "token_type": "bearer"}

def current(sc: SecurityScopes, tok: Annotated[str, Depends(oauth2)]):
    hdr = {"WWW-Authenticate": f'Bearer scope="{sc.scope_str}"'}
    try:
        p = jwt.decode(tok, SECRET, algorithms=["HS256"], audience="my-api")
    except jwt.InvalidTokenError as e:
        raise HTTPException(401, f"Invalid token: {type(e).__name__}", headers=hdr)
    if not USERS.get(p["sub"], {}).get("active"):
        raise HTTPException(401, "inactive", headers=hdr)
    for s in sc.scopes:
        if s not in p["scope"].split():
            raise HTTPException(403, f"Missing scope {s}", headers=hdr)
    return p["sub"]

@app.get("/items")
def items(u: Annotated[str, Security(current, scopes=["items:read"])]): return {"user": u}

@app.get("/admin")
def admin(u: Annotated[str, Security(current, scopes=["admin"])]): return {"user": u}

c = TestClient(app)
r = c.get("/items"); print(r.status_code, r.headers["www-authenticate"], r.json())
t = c.post("/token", data={"username": "ada", "password": "pw"}).json()
H = {"Authorization": "Bearer " + t["access_token"]}
print(c.get("/items", headers=H).json())
r = c.get("/admin", headers=H); print(r.status_code, r.json(), r.headers["www-authenticate"])
print(c.get("/items", headers={"Authorization": "Bearer " + make("ada", ttl=-5)}).json())
forged = jwt.encode({"sub": "ada", "exp": int(time.time()) + 60, "aud": "my-api", "scope": "admin"},
                    "wrong-key-wrong-key-wrong-key-12345", algorithm="HS256")
print(c.get("/admin", headers={"Authorization": "Bearer " + forged}).json())
def b64(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()
none_tok = b64({"alg": "none", "typ": "JWT"}) + "." + b64({"sub": "ada", "aud": "my-api", "scope": "admin", "exp": int(time.time()) + 60}) + "."
print(c.get("/admin", headers={"Authorization": "Bearer " + none_tok}).json())
print("anyone can read the payload:", jwt.decode(forged, options={"verify_signature": False}, algorithms=["HS256"])["scope"])`,
"Login, scoped routes, and four failures: no token, missing scope, expired token, forged signature, plus an alg:none token. The last line shows why the payload is not a place for secrets."),
        code("text",
`401 Bearer {'detail': 'Not authenticated'}
{'user': 'ada'}
403 {'detail': 'Missing scope admin'} Bearer scope="admin"
{'detail': 'Invalid token: ExpiredSignatureError'}
{'detail': 'Invalid token: InvalidSignatureError'}
{'detail': 'Invalid token: InvalidAlgorithmError'}
anyone can read the payload: admin`,
"Real output with PyJWT 2.15.1. Each failure is a different exception class, which is also what you want in your logs. Missing token is 401 from OAuth2PasswordBearer itself; a lacking scope is 403."),
        code("python",
`import hashlib
import secrets
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Security, status
from fastapi.security import APIKeyHeader
from fastapi.testclient import TestClient

STORED_HASH = hashlib.sha256(b"k-live-123").hexdigest()
api_key = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_key(key: Annotated[str | None, Security(api_key)]):
    candidate = hashlib.sha256((key or "").encode()).hexdigest()
    if key is None or not secrets.compare_digest(candidate, STORED_HASH):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid API key", headers={"WWW-Authenticate": "ApiKey"})


app = FastAPI()


@app.get("/ping", dependencies=[Depends(require_key)])
def ping():
    return {"ok": True}


c = TestClient(app)
r = c.get("/ping")
print("no key   ", r.status_code, r.headers["www-authenticate"])
print("wrong key", c.get("/ping", headers={"X-API-Key": "nope"}).status_code)
print("right key", c.get("/ping", headers={"X-API-Key": "k-live-123"}).json())
print(c.get("/openapi.json").json()["components"]["securitySchemes"])`,
"An API-key dependency attached to one route. auto_error=False lets us return our own 401 with a WWW-Authenticate header; the key is hashed and compared in constant time."),
        code("text",
`no key    401 ApiKey
wrong key 401
right key {'ok': True}
{'APIKeyHeader': {'type': 'apiKey', 'in': 'header', 'name': 'X-API-Key'}}`,
"Real output. The scheme also appears in the OpenAPI securitySchemes, which is what puts an Authorize button on /docs."),
        callout("warning", "The authentication line that gets left in", "The common real-world JWT mistake is `options={'verify_signature': False}` added while inspecting a token and committed by accident. Treat any appearance of `verify_signature` in a diff as a blocker, grep for it in CI, and have a second person review changes to decoding, hashing or scope checks."),
        callout("practice", "What the FastAPI JWT tutorial does", "The tutorial uses PyJWT with HS256 and a secret from `openssl rand -hex 32`, `exp` as now plus a delta, `sub` as a string unique across the application, Argon2 via pwdlib and a dummy-hash check against user enumeration by timing. For a first-party API I would copy those choices with the secret in the environment; for third parties use an identity provider instead of your own password database."),
      ],
    },
    {
      id: "async-and-background",
      title: "Async, threads, processes and background work",
      blocks: [
        p("One **event loop on one thread** runs all `async def` code per uvicorn worker, switching tasks at each `await`. Thousands of mostly-waiting requests interleave cheaply, at a price: code on the loop must return control quickly. A blocking call (`time.sleep`, `requests.get`, a sync DB driver, a CPU loop) freezes every request on that worker, including `/health`. CPU stays near idle because the thread is asleep, not computing. Unrelated endpoints stalling at low CPU is the signature."),
        p("So: `async def` endpoints run on the loop, use them only with awaitable libraries. Plain `def` endpoints (and `def` dependencies) run in a worker thread; the FastAPI docs say to use `def` for blocking libraries and `def` when unsure. The thread pool is finite: AnyIO's default limiter had **40 tokens** here, so request 41 waits. `asyncio.to_thread` uses a different pool, the loop's default executor, sized `min(32, os.cpu_count() + 4)` per the Python docs (12 on my 8-core laptop; Lab 1 shows 13 calls taking two waves). Threads share the GIL, so **CPU-bound** work should go to a `ProcessPoolExecutor` or a queue worker. More uvicorn workers multiply how many loops can be blocked; they do not fix the blocking call."),
        code("python",
`import asyncio, time

async def heartbeat(ticks):
    last = time.perf_counter()
    while True:
        await asyncio.sleep(0.1)
        now = time.perf_counter()
        ticks.append(now - last)
        last = now

async def run(name, work):
    ticks = []
    hb = asyncio.create_task(heartbeat(ticks))
    await asyncio.sleep(0.35)
    ticks.clear()
    t = time.perf_counter()
    await work()
    took = time.perf_counter() - t
    await asyncio.sleep(0.15)
    hb.cancel()
    print(f"{name:22} work took {took:.2f}s, longest gap between heartbeats {max(ticks):.2f}s")

async def blocking(): time.sleep(1)
async def native(): await asyncio.sleep(1)
async def offloaded(): await asyncio.to_thread(time.sleep, 1)

async def main():
    await run("time.sleep (blocking)", blocking)
    await run("await asyncio.sleep", native)
    await run("await to_thread", offloaded)
asyncio.run(main())`,
"A heartbeat task ticks every 100 ms while a second task does one second of work three different ways. The longest gap between ticks is the loop lag your /health endpoint would suffer."),
        code("text",
`time.sleep (blocking)  work took 1.00s, longest gap between heartbeats 1.05s
await asyncio.sleep    work took 1.00s, longest gap between heartbeats 0.10s
await to_thread        work took 1.01s, longest gap between heartbeats 0.10s`,
"Real output. All three take one second of wall time; only the blocking one stops the heartbeat for a full second. The same measurement over HTTP is Lab 1."),
        code("python",
`import asyncio
import time
from concurrent.futures import ProcessPoolExecutor


def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


async def heartbeat(gaps):
    last = time.perf_counter()
    while True:
        await asyncio.sleep(0.05)
        now = time.perf_counter()
        gaps.append(now - last)
        last = now


async def measure(name, start_work):
    gaps = []
    beat = asyncio.create_task(heartbeat(gaps))
    await asyncio.sleep(0.2)
    gaps.clear()
    t = time.perf_counter()
    await start_work()
    took = time.perf_counter() - t
    await asyncio.sleep(0.1)
    beat.cancel()
    print(f"{name:24} took {took:.2f}s  longest heartbeat gap {max(gaps):.2f}s")


async def inline():
    fib(34)


async def main():
    loop = asyncio.get_running_loop()
    await measure("inline on the loop", inline)
    await measure("asyncio.to_thread", lambda: asyncio.to_thread(fib, 34))
    with ProcessPoolExecutor(max_workers=2) as pool:
        await loop.run_in_executor(pool, fib, 5)
        await measure("ProcessPoolExecutor", lambda: loop.run_in_executor(pool, fib, 34))


if __name__ == "__main__":
    asyncio.run(main())`,
"The same CPU-bound function (fib(34)) three ways while a heartbeat ticks every 50 ms. The __main__ guard matters because process pools re-import the module on macOS and Windows."),
        code("text",
`inline on the loop       took 0.95s  longest heartbeat gap 1.00s
asyncio.to_thread        took 1.84s  longest heartbeat gap 0.08s
ProcessPoolExecutor      took 1.01s  longest heartbeat gap 0.05s`,
"Real output of one run. A second run gave 1.24s/1.29s, 0.95s/0.07s and 0.93s/0.05s: wall times for to_thread vary because the thread competes for the GIL, but the heartbeat gap stays small for both offloads and is a full second inline."),
        p("**BackgroundTasks** runs a function after the response is sent (sync or async; sync goes to the threadpool). Three mistakes: constructing `BackgroundTasks()` by hand attaches nothing; `add_task(send(x))` calls immediately instead of scheduling (pass callable and arguments separately); and expecting a result channel, since a failure is only a traceback in the log (I saw `201 Created` followed by `Exception in ASGI application` for a task raising `ConnectionError`, with no retry)."),
        p("It is in-process, non-durable, with no retries, scheduling or visibility; a deploy drops pending tasks. The FastAPI docs say to use it for small work needing the app's own objects and a tool like Celery with a broker for heavy or multi-process work. For anything that must happen, enqueue to a real queue, make the job idempotent (delivery is at least once) and ideally write the job in the same transaction as the data (the **outbox pattern**)."),
        code("python",
`from fastapi import BackgroundTasks, FastAPI
from fastapi.testclient import TestClient

done = []
app = FastAPI()

@app.post("/ok")
def ok(bt: BackgroundTasks):
    bt.add_task(done.append, "injected")      # callable and args, not a call
    return {}

@app.post("/lost")
def lost():
    bt = BackgroundTasks()                    # never attached to the response
    bt.add_task(done.append, "manual")
    return {}

c = TestClient(app)
c.post("/ok"); c.post("/lost")
print(done)`,
"The injected BackgroundTasks ran; the hand-built one was silently discarded."),
        code("text",
`['injected']`,
"Real output. Nothing was logged for the lost task, which is why this bug survives until someone notices the missing emails."),
        callout("example", "Worked example: capacity of a synchronous endpoint", "A plain `def` endpoint calls a partner API averaging 0.8 s. One worker has 40 threads, so by Little's law throughput at saturation is concurrency over latency: 40 / 0.8 = 50 requests per second, and 4 workers give 200. If the partner slows to 4 s, 4 x 40 / 4 = 40 requests per second, a 5x loss from a 5x slower dependency, and the 41st concurrent request on each worker queues. I measured the step: 40 concurrent 3 s requests took about 3.1 s, 41 took about 6.1 s. The fix is a timeout on the outbound call, not more threads."),
        callout("practice", "What the docs and Ruff say", "The FastAPI async page splits it plainly: `def` for blocking libraries, `async def` only with awaitable I/O, a queue tool for heavy work. Ruff's ASYNC210 (blocking-http-call-in-async-function) flags blocking HTTP calls inside `async def`; run the async rule family in CI. On Monday: add a loop-lag probe (Lab 1) and alert on lag above a few hundred milliseconds."),
      ],
    },
    {
      id: "lifespan-testing-middleware",
      title: "Lifespan, testing the app, and middleware",
      blocks: [
        p("Some things exist once per process: a DB engine, an HTTP client pool, a loaded model. ASGI has a lifespan handshake for them, exposed in FastAPI as an async context manager passed to the constructor: code before `yield` is startup, after is shutdown, and `app.state` holds what you built. `@app.on_event` still exists in this version but is deprecated. If startup raises, the server exits ('Application startup failed. Exiting.'), which is right: a pod with no database should crash, not accept traffic."),
        p("Two classic bugs. Defining a lifespan but writing `FastAPI()` instead of `FastAPI(lifespan=lifespan)` leaves `app.state` empty. And `TestClient` runs lifespan only as a context manager; `TestClient(app).get(...)` and `httpx.AsyncClient(transport=ASGITransport(app=app))` skip it. My testing shape: a fixture that sets `dependency_overrides`, enters `with TestClient(app) as c`, yields and clears; sync tests; assert status and exact `loc`; exact key sets for anything with secrets; a real database rolled back per test."),
        p("**Middleware** wraps every request. `@app.middleware('http')` (BaseHTTPMiddleware) is convenient but runs the app in a separate task, and Starlette documents that it prevents `ContextVar` changes from propagating upwards. A **pure ASGI middleware** (`__init__(app)` and `async __call__(scope, receive, send)`) has no such cost. Two rules: check `scope['type']`, because middleware also sees the `lifespan` scope, which has no `headers`, and an unconditional `scope['headers']` kills startup with KeyError; and add response headers by wrapping `send` and editing `http.response.start`."),
        p("The canonical use is a **request id**: reuse an incoming `x-request-id` or generate one, store it in a `ContextVar`, echo it in the response, stamp it on log records with a `logging.Filter`, and reset the token in `finally`. Set it in the middleware and read it downstream: as the last output shows, even pure ASGI sees a value set inside a sync `def` endpoint only as the default, because FastAPI runs `def` endpoints in a thread with a copy of the context."),
        code("python",
`import logging
from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import Annotated
from uuid import uuid4
from fastapi import Depends, FastAPI, Request
from pydantic import BaseModel
from starlette.datastructures import MutableHeaders

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

class RequestIdMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = dict(scope["headers"]).get(b"x-request-id")
        request_id = incoming.decode() if incoming else uuid4().hex
        token = request_id_var.set(request_id)

        async def send_with_id(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["x-request-id"] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            request_id_var.reset(token)

class RequestIdFilter(logging.Filter):
    def filter(self, record):
        record.request_id = request_id_var.get()
        return True

log = logging.getLogger("api")

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.greeting = "hello"
    yield

def get_user() -> str:
    raise RuntimeError("real auth not available in tests")

class ItemIn(BaseModel):
    name: str

app = FastAPI(lifespan=lifespan)
app.add_middleware(RequestIdMiddleware)

@app.get("/me")
def me(user: Annotated[str, Depends(get_user)]):
    log.warning("handling /me for %s", user)
    return {"user": user}

@app.post("/items")
def create(item: ItemIn): return item`,
"File app_mod.py: a pure ASGI request-id middleware with the scope-type guard, a logging filter that reads the context variable, a lifespan that sets state, and two routes."),
        code("python",
`import logging
import httpx, pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from app_mod import app, get_user, lifespan, RequestIdFilter

def fresh_app():
    a = FastAPI(lifespan=lifespan)
    @a.get("/greeting")
    def g(request: Request): return {"greeting": request.app.state.greeting}
    return a

@pytest.fixture
def client():
    app.dependency_overrides[get_user] = lambda: "ada"
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def test_422_location(client):
    r = client.post("/items", json={})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "name"]

def test_request_id_roundtrip(client):
    r = client.get("/me", headers={"x-request-id": "abc123"})
    assert r.headers["x-request-id"] == "abc123"

def test_log_has_request_id(client, caplog):
    logging.getLogger("api").addFilter(RequestIdFilter())
    with caplog.at_level(logging.WARNING, logger="api"):
        client.get("/me", headers={"x-request-id": "abc123"})
    assert [r.request_id for r in caplog.records] == ["abc123"]

def test_lifespan_skipped_without_with():
    r = TestClient(fresh_app(), raise_server_exceptions=False).get("/greeting")
    assert r.status_code == 500
    with TestClient(fresh_app()) as c:
        assert c.get("/greeting").json() == {"greeting": "hello"}

@pytest.mark.anyio
async def test_async_client_has_no_lifespan():
    transport = httpx.ASGITransport(app=fresh_app(), raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
        r = await c.get("/greeting")
    assert r.status_code == 500`,
"File test_app.py, with a conftest.py containing an anyio_backend fixture that returns \"asyncio\". fresh_app builds a new app per test because app.state survives between tests on a shared app object."),
        code("text",
`$ python -m pytest -q
.....                                                                    [100%]
5 passed in 1.00s`,
"Real output. My first version of the two lifespan tests failed with 200 instead of 500, because earlier tests had already run lifespan on the shared app and left app.state.greeting set. Test pollution through app.state is real; build a fresh app, or clear the state."),
        code("text",
`base /async-endpoint
  @app.middleware('http') sees 'anon'
base /sync-endpoint
  @app.middleware('http') sees 'anon'
pure /async-endpoint
  pure ASGI middleware sees   'ada'
pure /sync-endpoint
  pure ASGI middleware sees   'anon'`,
"Real output of a ContextVar set inside the endpoint and read afterwards in each middleware style. Only pure ASGI plus an async endpoint sees the value, which is why the request id is set in the middleware, before the endpoint, and read downstream."),
      ],
    },
    {
      id: "cors",
      title: "CORS: what the browser enforces and what the server must send",
      blocks: [
        p("The browser's **same-origin policy** stops a page reading responses from another origin (scheme plus host plus port, no path). **CORS** is the server's opt-in, sent as headers. The browser enforces it, not the server: curl and Postman ignore CORS, so 'works in Postman' tells you nothing."),
        p("For anything but a simple request the browser first sends a **preflight** `OPTIONS` with `Origin` and `Access-Control-Request-Method`. Per MDN, a non-GET/HEAD/POST method, a header outside the safelist (including `Authorization`) or a JSON content type triggers one, so almost every JSON call from a browser does. Starlette's `CORSMiddleware` answers it (default max-age 600 s). Origins must match exactly, so `http://localhost:3000/` never matches the `Origin` the browser sends and the preflight returns **400 Disallowed CORS origin**. The FastAPI defaults are restrictive (`allow_methods=['GET']`, no extra headers, no credentials). The last middleware added is the outermost."),
        p("Two findings beyond the tutorial. `allow_origins=['*']` with `allow_credentials=True`: the FastAPI docs say it is not allowed, but Starlette 1.11.2 accepts it and mirrors whatever `Origin` arrives, so `https://evil.example` got `access-control-allow-origin: https://evil.example` plus credentials true. That is a wildcard with credentials; use an explicit list from settings. And a **500 can look like a CORS error**: unhandled exceptions are answered by Starlette's outermost error layer, outside the CORS middleware, so the response has no CORS headers and the browser hides the real status. Handlers for specific exception classes run inside the stack and keep their headers; a catch-all `Exception` handler does not."),
        code("python",
`from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

def make(origins, creds=False):
    app = FastAPI()
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=creds,
                       allow_methods=["*"], allow_headers=["*"])
    @app.get("/items")
    def items(): return []
    @app.get("/boom")
    def boom(): raise RuntimeError("boom")
    return app

preflight = {"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"}
def cors(r): return {k: v for k, v in r.headers.items() if k == "access-control-allow-origin" or k == "access-control-allow-credentials"}

for origins in (["http://localhost:3000/"], ["http://localhost:3000"]):
    r = TestClient(make(origins)).options("/items", headers=preflight)
    print(origins, r.status_code, r.text, cors(r))
r = TestClient(make(["*"], True)).get("/items", headers={"Origin": "https://evil.example"})
print("wildcard + credentials:", r.status_code, cors(r))
r = TestClient(make(["http://localhost:3000"]), raise_server_exceptions=False).get("/boom", headers={"Origin": "http://localhost:3000"})
print("handler raised:", r.status_code, cors(r))`,
"Four situations: trailing slash, correct origin, wildcard plus credentials, and an unhandled exception."),
        code("text",
`['http://localhost:3000/'] 400 Disallowed CORS origin {}
['http://localhost:3000'] 200 OK {'access-control-allow-origin': 'http://localhost:3000'}
wildcard + credentials: 200 {'access-control-allow-origin': 'https://evil.example', 'access-control-allow-credentials': 'true'}
handler raised: 500 {}`,
"Real output with Starlette 1.11.2. The trailing slash gets 400 and no allow-origin header. The wildcard-plus-credentials policy mirrors an arbitrary origin. The 500 has no CORS headers at all."),
        callout("example", "Worked example: reading a CORS failure in three steps", "The console says the preflight lacked `Access-Control-Allow-Origin`. Step 1: replay it, `curl -i -X OPTIONS http://localhost:8000/items -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: POST'`. A 400 'Disallowed CORS origin' means the origin list does not match (slash, port, scheme); a 200 with allow headers means the policy is fine. Step 2: replay the real request with the Origin header; a 500 with no allow-origin means the server raised, so read the traceback. Step 3: check the page's real origin (127.0.0.1 and localhost differ). Each step halves the problem."),
        callout("practice", "FastAPI and MDN agree on the defaults", "MDN says credentialed requests need an explicit origin and describes the preflight headers as above; FastAPI lists restrictive defaults. Its own example sets wildcards together with credentials, which the same page forbids, so list the origins, methods and headers you actually use. On Monday: load origins from settings per environment, test that an unlisted origin gets 400, keep CORS outermost."),
      ],
    },
    {
      id: "database-sessions",
      title: "Database sessions, connection pools and the leak that takes the API down",
      blocks: [
        p("Opening a database connection is expensive, so apps keep a **pool** and lend connections out. SQLAlchemy's `QueuePool` knobs: `pool_size`, `max_overflow`, `pool_timeout` (seconds to wait before `TimeoutError`) and `pool_pre_ping` (test before lending). A **session** borrows a connection on first use and returns it when closed."),
        p("The wiring: one engine, one `async_sessionmaker(expire_on_commit=False)`, and one dependency per request that opens the session with `async with` and yields it, so the connection returns even when the handler raises. The SQLAlchemy docs recommend `expire_on_commit=False` for asyncio and say an `AsyncSession` is not safe to share between concurrent tasks. **Lazy loading** cannot work in async code: touching `user.orders` raised `StatementError` wrapping `MissingGreenlet` in my run. Use `selectinload`, `await session.refresh(obj, ['orders'])`, or `lazy='raise'` to fail loudly."),
        code("python",
`import asyncio
from sqlalchemy import ForeignKey, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, selectinload

class Base(DeclarativeBase): pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    orders: Mapped[list["Order"]] = relationship(back_populates="user")

class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    user: Mapped[User] = relationship(back_populates="orders")

async def main():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False)
    async with Session() as s:
        s.add(User(id=1, orders=[Order(id=1), Order(id=2)]))
        await s.commit()
    async with Session() as s:
        user = (await s.execute(select(User).where(User.id == 1))).scalar_one()
        try:
            print(len(user.orders))
        except Exception as e:
            print(type(e).__name__, "-", str(e).splitlines()[0][:110])
    async with Session() as s:
        user = (await s.execute(select(User).options(selectinload(User.orders)).where(User.id == 1))).scalar_one()
        print("with selectinload:", len(user.orders))
    async with Session() as s:
        user = (await s.execute(select(User).where(User.id == 1))).scalar_one()
        await s.refresh(user, ["orders"])
        print("with refresh:", len(user.orders))
asyncio.run(main())`,
"Needs pip install aiosqlite for an in-memory database. Three ways to read a relationship: implicit lazy load (fails), selectinload, and an explicit refresh."),
        code("text",
`StatementError - (sqlalchemy.exc.MissingGreenlet) greenlet_spawn has not been called; can't call await_() here. Was IO attempte
with selectinload: 2
with refresh: 2`,
"Real output with SQLAlchemy 2.1.10. The error is reported as StatementError wrapping MissingGreenlet, so catch the right thing if you want to detect it in tests. A RuntimeWarning about a coroutine never awaited also prints."),
        p("The incident arithmetic: ceiling = instances x workers x (`pool_size` + `max_overflow`), shared with migrations, cron and your own psql, against Postgres `max_connections` (100 in the official image, checked with `show max_connections`). A **leak** (a session never closed) leaves connections checked out; requests then wait `pool_timeout` and fail with `QueuePool limit ... reached`, and Postgres shows the connections as `idle in transaction`. `select state, count(*) from pg_stat_activity group by state` tells 'too few connections' from 'someone holds them'. A bigger pool only moves the failure onto Postgres. Bound the damage with `idle_in_transaction_session_timeout` and `statement_timeout`, keep transactions short (no outbound HTTP while a session is open), and use PgBouncer when a fleet needs more."),
        code("python",
`pods, workers, pool_size, overflow, server_limit = 3, 4, 5, 5, 100
ceiling = pods * workers * (pool_size + overflow)
print(f"{pods} pods x {workers} workers x ({pool_size} + {overflow}) = {ceiling} connections, server allows {server_limit}")
budget = 80
per_worker = budget // (pods * workers)
print(f"budget {budget} -> at most {per_worker} per worker; pool_size=4, max_overflow=2 gives {pods * workers * 6}")`,
"The ceiling arithmetic as code, so you can try your own fleet numbers."),
        code("text",
`3 pods x 4 workers x (5 + 5) = 120 connections, server allows 100
budget 80 -> at most 6 per worker; pool_size=4, max_overflow=2 gives 72`,
"Real output. Lab 3 reproduces the leak against a real Postgres."),
        callout("example", "Worked example: sizing a pool", "3 pods with `-w 4` give 12 engines, each `pool_size=5, max_overflow=5`: 12 x 10 = 120, over the server's 100 before counting operations. Leaving 20 spare means 80 / 12 = 6.67, so 6 per process: `pool_size=4, max_overflow=2` gives 12 x 6 = 72. Demand check by Little's law: 50 requests per second with a 20 ms transaction holds 50 x 0.020 = 1 connection on average, so 6 is generous. The real risk is a leak or a slow transaction, not a small pool."),
        callout("practice", "What the SQLAlchemy asyncio docs prescribe", "The docs recommend `expire_on_commit=False` for asyncio, one `AsyncSession` per concurrent task (for instance inside `asyncio.gather`), and list the lazy-loading remedies above, including `lazy='raise'`. On Monday: export pool checked-out count and wait time, alert on `idle in transaction` older than a minute, and ban hand-created sessions in route code."),
      ],
    },
    {
      id: "streaming-settings-running",
      title: "Uploads, streaming, WebSockets, settings and running it",
      blocks: [
        p("**Uploads.** `bytes = File()` reads the whole file into memory; `UploadFile` is a spooled temporary file read in chunks with `await file.read(size)`. Forms and files need `python-multipart`; without it FastAPI raises 'Form data requires \"python-multipart\" to be installed' as soon as the route is declared (I uninstalled it to check). Every attribute is client-controlled: a PNG named `evil.exe` with type `application/x-msdownload` arrived with exactly those values. So sniff magic bytes (or decode with an image library), generate your own storage name, enforce size while reading chunks, and enforce it at the proxy too (nginx `client_max_body_size`), because the proxy accepts the body first."),
        p("**Streaming.** `StreamingResponse` sends a generator's chunks as produced (flat memory); `FileResponse` streams from disk. Test streaming routes with your middleware in place, since BaseHTTPMiddleware wraps the body. **WebSockets** need `await websocket.accept()` before any receive or send, and reads raise `WebSocketDisconnect` when the client leaves, which is where you clean up. Each open socket holds a task, so plan for concurrent connections."),
        code("python",
`import asyncio
from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

app = FastAPI()
MAX_BYTES = 1024
SIGNATURES = (bytes.fromhex("89504e470d0a1a0a"), bytes.fromhex("ffd8ff"))    # PNG, JPEG

@app.post("/avatars")
async def upload(file: UploadFile):
    head = await file.read(16)
    if not head.startswith(SIGNATURES):
        raise HTTPException(415, "PNG or JPEG only")
    size = len(head)
    while chunk := await file.read(256):
        size += len(chunk)
        if size > MAX_BYTES:
            raise HTTPException(413, "File too large")
    return {"bytes": size, "client_name": file.filename, "client_type": file.content_type}

async def numbers():
    for i in range(3):
        yield f"{i},"
        await asyncio.sleep(0)

@app.get("/stream")
async def stream(): return StreamingResponse(numbers(), media_type="text/plain")

@app.websocket("/ws")
async def ws(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.send_text("echo: " + await websocket.receive_text())
    except WebSocketDisconnect:
        print("client left")

c = TestClient(app)
png = bytes.fromhex("89504e470d0a1a0a") + b"0" * 100
print(c.post("/avatars", files={"file": ("evil.exe", png, "application/x-msdownload")}).json())
print(c.post("/avatars", files={"file": ("a.png", b"MZ" + b"0" * 100, "image/png")}).status_code)
print(c.post("/avatars", files={"file": ("a.png", png + b"0" * 2000, "image/png")}).status_code)
print(c.get("/stream").text)
with c.websocket_connect("/ws") as w:
    w.send_text("hi"); print(w.receive_text())`,
"Magic-byte check, chunked size limit, a stream, and a WebSocket echo. The first upload is a real PNG header with a hostile filename and content type."),
        code("text",
`{'bytes': 108, 'client_name': 'evil.exe', 'client_type': 'application/x-msdownload'}
415
413
0,1,2,
echo: hi
client left`,
"Real output. The bytes were accepted because the content is a PNG; the filename and type are reported back exactly as the client claimed, which is why you must never trust them. A file that says image/png but starts with MZ is rejected with 415, an oversize one with 413."),
        p("**Settings.** `pydantic-settings` fills a `BaseSettings` class from the environment, name matched case-insensitively with `env_prefix` prepended, so prefix `APP_` reads `APP_DATABASE_URL` and ignores `DATABASE_URL`. Priority per its docs: constructor arguments, environment variables, dotenv file, secrets directory, defaults. Bad settings crash at startup with a clear message, which is where to fail."),
        code("python",
`import os
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="APP_")
    database_url: str
    debug: bool = False

open(".env", "w").write("APP_DEBUG=true\\nAPP_DATABASE_URL=postgresql://from-dotenv/db\\n")
print(Settings())
os.environ["APP_DEBUG"] = "false"
print(Settings())
os.remove(".env")
os.environ.pop("APP_DEBUG"); os.environ["DATABASE_URL"] = "no-prefix"
try:
    Settings()
except Exception as e:
    print(str(e).splitlines()[0]); print(str(e).splitlines()[1])`,
"Precedence and prefix in one script, run in an empty directory. The dotenv file is written and deleted by the script."),
        code("text",
`database_url='postgresql://from-dotenv/db' debug=True
database_url='postgresql://from-dotenv/db' debug=False
1 validation error for Settings
database_url`,
"Real output with pydantic-settings 2.16.4. The real environment variable APP_DEBUG=false beat the dotenv file. The unprefixed DATABASE_URL was not read, so with no dotenv file the field is reported missing."),
        p("**Docker basics.** Inside a container `localhost` is the container, so a database host is the Compose service name, and a server bound to `127.0.0.1` is unreachable through a published port: bind `0.0.0.0`. Use the exec form of `CMD` so the server is PID 1 and receives SIGTERM directly. I did not run Compose; the lifespan failure with a refused connection was reproduced separately."),
        code("dockerfile",
`FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir fastapi uvicorn
COPY app.py .
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]`,
"Exec-form CMD and an explicit 0.0.0.0 bind. app.py is a one-route app with GET /health. A shell-form variant (CMD uvicorn app:app --host 0.0.0.0 --port 8000) was built for the comparison."),
        code("text",
`$ docker run -d --rm -p 127.0.0.1:8821:8000 falab-api:exec uvicorn app:app --host 127.0.0.1 --port 8000
$ curl -s -m 3 -o /dev/null -w 'host curl: HTTP %{http_code}\\n' localhost:8821/health
host curl: HTTP 000
$ docker exec ... python -c "...urlopen('http://127.0.0.1:8000/health')..."
inside container: b'{"ok":true}'

$ docker run -d --rm -p 127.0.0.1:8821:8000 falab-api:exec        # CMD binds 0.0.0.0
{"ok":true} HTTP 200
PID 1 (exec form):  /usr/local/bin/python3.12 /usr/local/bin/uvicorn app:app --host 0.0.0.0 --port 8000
PID 1 (shell form): /bin/sh -c uvicorn app:app --host 0.0.0.0 --port 8000
docker stop: 0.64s (exec form), 1.91s (shell form)`,
"Real output, trimmed. The loopback-bound server answered inside the container and not through the published port. In shell form PID 1 is sh, not uvicorn. The stop times are single runs on one machine; treat them as direction, not a benchmark."),
        p("**Running it.** Development: `uvicorn app:app --reload` (mutually exclusive with `--workers`; in Docker it needs a bind mount). Production: one process uses one core, so run several, either `uvicorn --workers N` or gunicorn as supervisor with `-k uvicorn_worker.UvicornWorker`; the uvicorn docs call the latter the simplest production setup and deprecate `uvicorn.workers` in favour of the `uvicorn-worker` package. In containers I prefer one process per container and scale with replicas, so the orchestrator sees each failure; use gunicorn workers when the container owns several cores. Gunicorn suggests 2-4 x cores for its default worker types; measure for async. Behind a load balancer set `--forwarded-allow-ips` to proxies you control."),
        p("Gunicorn's **timeout** (default 30 s) kills workers whose heartbeat is stale. A blocked event loop stops the heartbeat, so a long `time.sleep` in an `async def` endpoint gets the worker killed mid-request (`WORKER TIMEOUT`). Raising `--timeout` only hides the blocked loop. With gunicorn 27.0.1 and a 3 s timeout, the client saw the connection drop, the master logged the timeout, sent SIGABRT and booted a fresh worker."),
        code("bash",
`gunicorn gapp:app -k uvicorn_worker.UvicornWorker -w 1 --timeout 3 -b 127.0.0.1:8814`,
"gapp.py is a FastAPI app with async /health and an async /block that calls time.sleep(8). Call /block, then /health."),
        code("text",
`block: HTTP 000 after 3.97s
{"ok":true}
[INFO] Booting worker with pid: 44773
[INFO] Application startup complete.
[CRITICAL] WORKER TIMEOUT (pid:44773)
[WARNING] Worker (pid:44773) was sent SIGABRT!
[INFO] Booting worker with pid: 44811`,
"Real output, trimmed (timestamps removed). HTTP 000 is curl reporting that the connection closed with no response. The replacement worker serves /health immediately."),
        callout("practice", "Process management in the docs", "The uvicorn deployment page recommends gunicorn with uvicorn workers, moves `uvicorn.workers` to the `uvicorn-worker` package and says to trust only proxies you control; the gunicorn reference gives timeout 30 s and workers in the 2-4 x cores range. My container checklist: validated settings, a `/health` route, graceful shutdown so lifespan cleanup runs, and `--timeout` near the default so a blocked loop is detected."),
      ],
    },
    {
      id: "lab-1-blocked-event-loop",
      title: "Lab 1: Block the event loop, measure it, and fix it",
      blocks: [
        callout("practice", "Lab 1 logistics", "Time: 20 to 30 minutes. Prerequisites: Python 3.12, a virtualenv with `pip install fastapi uvicorn httpx2 httpx`, and two terminals. Everything runs on localhost. The output below is from my machine (8 cores, FastAPI 0.168.3, uvicorn 0.58.0); your timings will differ slightly but the shape should match."),
        p("Goal: reproduce the 'health check times out at idle CPU' incident, watch a loop-lag probe catch it, and measure the capacity cliff of the threadpool. You will observe that an `async def` endpoint calling `time.sleep` freezes `/health` for the full sleep, that the same work in a `def` endpoint or behind `await` does not, and that 41 concurrent requests take twice as long as 40."),
        list([
          "Create a directory `lab1` and save the two files below as `app.py` and `probe.py`.",
          "In terminal A run `uvicorn app:app --port 8000`. Leave it running and keep an eye on its output.",
          "In terminal B run the health probe for all four slow endpoints: `python probe.py health /bad /threaded /offloaded /native`. Each call starts a 3-second request, waits 0.3 seconds, then times a `/health` call.",
          "Read the numbers. Only `/bad` should make `/health` slow. Then look at terminal A for a warning line from the loop-lag probe.",
          "Run the burst tests: `python probe.py burst /threaded 40`, then 41, then 80. Then run `python probe.py burst /offloaded 12` and 13.",
          "Compare the two pools. Work out from the numbers how many threads each endpoint type allows at once."
        ], true),
        code("python",
`import asyncio
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI

log = logging.getLogger("uvicorn.error")


async def monitor_loop_lag(interval: float = 0.1, threshold: float = 0.25):
    while True:
        start = time.perf_counter()
        await asyncio.sleep(interval)
        lag = time.perf_counter() - start - interval
        if lag > threshold:
            log.warning("event loop lag %.2fs", lag)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(monitor_loop_lag())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/bad")
async def bad():
    time.sleep(3)
    return {"slept": 3}


@app.get("/threaded")
def threaded():
    time.sleep(3)
    return {"slept": 3}


@app.get("/offloaded")
async def offloaded():
    await asyncio.to_thread(time.sleep, 3)
    return {"slept": 3}


@app.get("/native")
async def native():
    await asyncio.sleep(3)
    return {"slept": 3}`,
"app.py. Four 3-second endpoints that differ only in how they wait, plus a lifespan task that logs a warning when the loop wakes up more than 0.25 s late."),
        code("python",
`import sys
import threading
import time

import httpx

BASE = "http://127.0.0.1:8000"


def timed(path, out):
    t = time.perf_counter()
    httpx.get(BASE + path, timeout=60)
    out.append(time.perf_counter() - t)


def with_health_probe(endpoint):
    slow = []
    th = threading.Thread(target=timed, args=(endpoint, slow))
    th.start()
    time.sleep(0.3)
    health = []
    timed("/health", health)
    th.join()
    print(f"{endpoint:11} took {slow[0]:.2f}s   /health during it: {health[0]:.2f}s")


def burst(endpoint, n):
    client = httpx.Client(base_url=BASE, timeout=60)
    t = time.perf_counter()
    threads = [threading.Thread(target=client.get, args=(endpoint,)) for _ in range(n)]
    [x.start() for x in threads]
    [x.join() for x in threads]
    print(f"{n:3d} concurrent {endpoint}: {time.perf_counter() - t:.1f}s")


if sys.argv[1] == "health":
    for ep in sys.argv[2:]:
        with_health_probe(ep)
else:
    burst(sys.argv[2], int(sys.argv[3]))`,
"probe.py. The health mode times /health while a slow call is in flight; the burst mode fires N concurrent calls with a shared client and prints total wall time."),
        p("**Expected observation.** This is real output from my run:"),
        code("text",
`$ python probe.py health /bad /threaded /offloaded /native
/bad        took 3.09s   /health during it: 2.80s
/threaded   took 3.16s   /health during it: 0.06s
/offloaded  took 3.06s   /health during it: 0.03s
/native     took 3.04s   /health during it: 0.03s

$ for n in 10 40 41 80; do python probe.py burst /threaded $n; done
 10 concurrent /threaded: 3.1s
 40 concurrent /threaded: 3.1s
 41 concurrent /threaded: 6.1s
 80 concurrent /threaded: 6.1s

$ python probe.py burst /offloaded 12     # 8-core laptop
 12 concurrent /offloaded: 3.7s
$ python probe.py burst /offloaded 13
 13 concurrent /offloaded: 6.3s

# terminal A
WARNING:  event loop lag 3.00s`,
"Real output. The health check waited 2.80 s behind /bad. The threadpool cliff is at 40 for def endpoints and at 12 for asyncio.to_thread on this 8-core machine (min(32, 8 + 4) = 12)."),
        p("**Break it on purpose.** Edit `/native` and put `time.sleep(3)` after the `await asyncio.sleep(3)` line, restart uvicorn and rerun the health probe for `/native`. Predict the result before you run it: the endpoint now blocks the loop for 3 seconds after its first wait, so `/health` stalls during the second half and the loop-lag warning appears again. The symptom (a healthy-looking endpoint that makes unrelated endpoints slow, at near-zero CPU) leads to the cause (a blocking call hidden in an `async def`) only if you have the lag log or a stack dump. That is why the probe belongs in production. Fix: replace the call with its awaitable version, or move it with `await asyncio.to_thread(...)`, or make the endpoint a plain `def`."),
        p("Reading the capacity numbers: 40 requests at 3 s finished in 3.1 s because all 40 got a thread, and 41 finished in 6.1 s because the 41st waited for a free thread and then ran for its own 3 s. The `/offloaded` cliff at 12 to 13 shows that `asyncio.to_thread` draws from a different, smaller pool. If you move blocking calls off the loop with `to_thread`, you have changed which limit you hit, not removed the limit."),
        code("bash",
`# terminal A: Ctrl+C to stop uvicorn
cd .. && rm -r lab1`,
"Cleanup. The lab only created files in its own directory."),
      ],
    },
    {
      id: "lab-2-cors-and-request-id",
      title: "Lab 2: A CORS wall, a request id, and a 500 that hides",
      blocks: [
        callout("practice", "Lab 2 logistics", "Time: 20 to 25 minutes. Prerequisites: the same virtualenv as Lab 1 and curl. No browser is needed: curl replays what the browser sends, which is the whole point. Output below is real, from FastAPI 0.168.3 and Starlette 1.11.2, with date and server headers removed."),
        p("Goal: configure `CORSMiddleware` and a pure ASGI request-id middleware, replay a browser preflight with curl, break the origin list with a trailing slash, and discover that an unhandled exception returns a 500 with neither CORS headers nor a request id. You will observe a 200 preflight, a 400 'Disallowed CORS origin', and a 500 that a browser would report as a CORS failure."),
        list([
          "Create `lab2/app.py` from the file below. The middleware order matters: `add_middleware` is called for the request-id middleware first and for CORS last, which makes CORS the outermost of the two.",
          "Run `uvicorn app:app --port 8000` in terminal A.",
          "Replay a preflight: `curl -si -X OPTIONS http://127.0.0.1:8000/items -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: content-type'`. Look for `access-control-allow-origin` in the response.",
          "Replay the real request with an id: `curl -si http://127.0.0.1:8000/items -H 'Origin: http://localhost:3000' -H 'x-request-id: abc123'`. Look for the same id echoed back.",
          "Request the failing route: `curl -si http://127.0.0.1:8000/boom -H 'Origin: http://localhost:3000'`. Look at which headers are missing and read the traceback in terminal A.",
          "Break it on purpose in the next step, then clean up."
        ], true),
        code("python",
`import os
from contextvars import ContextVar
from uuid import uuid4

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import MutableHeaders

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")


class RequestIdMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = dict(scope["headers"]).get(b"x-request-id")
        request_id = incoming.decode() if incoming else uuid4().hex
        token = request_id_var.set(request_id)

        async def send_with_id(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["x-request-id"] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            request_id_var.reset(token)


ORIGINS = os.environ.get("ORIGINS", "http://localhost:3000").split(",")

app = FastAPI()
app.add_middleware(RequestIdMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/items")
def items():
    return [{"id": 1}]


@app.get("/boom")
def boom():
    raise RuntimeError("kaboom")`,
"app.py. A pure ASGI request-id middleware with the scope-type guard, CORS configured from an environment variable, and one route that raises."),
        code("text",
`--- 1 preflight
HTTP/1.1 200 OK
vary: Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network
access-control-allow-methods: GET, POST
access-control-max-age: 600
access-control-allow-headers: Accept, Accept-Language, Authorization, Content-Language, Content-Type
access-control-allow-origin: http://localhost:3000
content-type: text/plain; charset=utf-8

OK
--- 2 real request + id
HTTP/1.1 200 OK
content-type: application/json
x-request-id: abc123
access-control-allow-origin: http://localhost:3000
vary: Origin

[{"id":1}]
--- 3 boom
HTTP/1.1 500 Internal Server Error
content-type: text/plain; charset=utf-8

Internal Server Error`,
"Real output, trimmed. Steps 1 and 2 carry the allow-origin header and the echoed request id. Step 3 has neither: the 500 was produced by the outermost error layer, outside both middlewares."),
        p("**Break it on purpose.** Stop uvicorn and restart it with a typo that people really make when copying an origin from a browser address bar: `ORIGINS=\"http://localhost:3000/\" uvicorn app:app --port 8000`. Replay the preflight from step 3. You should see the following, which I got:"),
        code("text",
`HTTP/1.1 400 Bad Request
vary: Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network
access-control-allow-methods: GET, POST
access-control-max-age: 600
access-control-allow-headers: Accept, Accept-Language, Authorization, Content-Language, Content-Type
content-length: 22
content-type: text/plain; charset=utf-8

Disallowed CORS origin`,
"Real output. Symptom: no access-control-allow-origin header, status 400. In a browser this appears as a failed preflight with the generic CORS message. Cause: the browser sends Origin: http://localhost:3000 with no slash, which does not equal the configured string. Fix: list origins exactly as scheme, host and port. Note that the other allow headers are still present, so the absence of allow-origin is the clue."),
        p("Now the second lesson. The 500 in step 3 carried no CORS headers and no `x-request-id`, so a browser would show 'blocked by CORS policy' and your log correlation would fail for exactly the requests you most want to trace. I checked in a scratch script that an exception with a registered handler (a domain error mapped to 409) does get the CORS header, and that a catch-all `Exception` handler still produces a response without it, because both are served by the outermost error layer. The practical rule: handle expected failures with handlers for specific exception classes so they pass through the middleware stack, fix unexpected ones at the source, and when a browser reports CORS, look for a 500 in curl and the server log first."),
        p("As an extension, write the test for the id middleware. A `TestClient` request with `x-request-id: abc123` must come back with the same header, and a request without one must come back with a 32-character hex id (a uuid4 hex). Add a test that a preflight from `http://evil.example` returns 400."),
        code("bash",
`# stop uvicorn with Ctrl+C, then
cd .. && rm -r lab2`,
"Cleanup."),
      ],
    },
    {
      id: "lab-3-connection-pool-leak",
      title: "Lab 3: Leak database connections and watch Postgres tell you",
      blocks: [
        callout("practice", "Lab 3 logistics", "Time: 25 to 35 minutes. Prerequisites: Docker, the Lab 1 virtualenv plus `pip install 'sqlalchemy[asyncio]' asyncpg`, and curl. The container maps Postgres to 127.0.0.1:55499 because the usual ports are often taken (I found another Postgres already listening on 55432 on my machine, and the first run failed with `role lab does not exist` until I changed the port). Output below is real: Postgres 16, SQLAlchemy 2.1.10, asyncpg 0.32.0."),
        p("Goal: run a FastAPI app with a deliberately tiny pool (2 connections plus 1 overflow, 2-second wait), prove the healthy dependency returns connections, then switch on a leak and read the failure from three places: HTTP status, pool status and `pg_stat_activity`. You will observe three successful requests, then every later request failing after exactly the pool timeout, with three connections stuck `idle in transaction`."),
        list([
          "Start Postgres: run the `docker run` command below and wait until `pg_isready` reports accepting connections.",
          "Create `lab3/dbapp.py` and `lab3/run.sh` from the files below and make the script executable with `chmod +x run.sh`.",
          "Run `./run.sh 0` (healthy). Read the six request lines, the pool status and the Postgres state counts.",
          "Run `./run.sh 1` (leaking). Compare. Open `run-1.log` and find the exception.",
          "Reproduce by hand what the script does: start `LEAK=1 uvicorn dbapp:app --port 8813`, call `curl localhost:8813/now` four times, then run the state query from the database section against the container.",
          "Fix the leak by running with `LEAK=0` again, and confirm that the count of `idle in transaction` is zero."
        ], true),
        code("bash",
`docker run -d --rm --name falab-pg -e POSTGRES_USER=lab -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=lab \\
  -p 127.0.0.1:55499:5432 postgres:16
until docker exec falab-pg pg_isready -U lab; do sleep 1; done`,
"A throwaway Postgres 16. --rm removes the container when it stops; the port is bound to localhost only."),
        code("python",
`import os
from collections.abc import AsyncIterator
from typing import Annotated
from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

URL = "postgresql+asyncpg://lab:lab@127.0.0.1:55499/lab"
engine = create_async_engine(URL, pool_size=2, max_overflow=1, pool_timeout=2, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)
LEAK = os.environ.get("LEAK") == "1"
held: list[AsyncSession] = []

async def get_db() -> AsyncIterator[AsyncSession]:
    if LEAK:
        session = SessionLocal()
        held.append(session)  # a stray reference keeps the connection checked out
        yield session
        return
    async with SessionLocal() as session:
        yield session

Db = Annotated[AsyncSession, Depends(get_db)]
app = FastAPI()

@app.get("/now")
async def now(db: Db):
    return {"now": str((await db.execute(text("select now()"))).scalar_one())}

@app.get("/pool")
async def pool():
    p = engine.pool
    return {"status": p.status()}`,
"dbapp.py. One engine with pool_size=2, max_overflow=1, pool_timeout=2. With LEAK=1 the dependency stores every session in a module-level list, which stands in for a real leak (a session captured by a background task or stored on a global) and never closes it."),
        code("bash",
`#!/bin/bash
LEAK=$1 uvicorn dbapp:app --port 8813 > "run-$1.log" 2>&1 &
PID=$!
for i in $(seq 1 30); do curl -s -o /dev/null localhost:8813/pool && break; sleep 0.5; done
for i in 1 2 3 4 5 6; do
  curl -s -m 8 -o /dev/null -w "req $i: %{http_code} in %{time_total}s\\n" localhost:8813/now
done
curl -s localhost:8813/pool; echo
docker exec falab-pg psql -U lab -c "select state, count(*) from pg_stat_activity where datname = 'lab' and pid <> pg_backend_pid() group by state"
kill $PID
wait $PID 2>/dev/null`,
"run.sh. Starts the app in the background, sends six requests, prints pool status and Postgres connection states, then stops the app."),
        code("text",
`=== LEAK=0
req 1: 200 in 0.105182s
...
req 6: 200 in 0.012136s
{"status":"Pool size: 2  Connections in pool: 1 Current Overflow: -1 Current Checked out connections: 0"}
 idle  |     1

=== LEAK=1
req 1: 200 in 0.055513s
req 2: 200 in 0.024260s
req 3: 200 in 0.026452s
req 4: 500 in 2.018830s
req 5: 500 in 2.085205s
req 6: 500 in 2.014238s
{"status":"Pool size: 2  Connections in pool: 0 Current Overflow: 1 Current Checked out connections: 3"}
        state        | count
---------------------+-------
 idle in transaction |     3

sqlalchemy.exc.TimeoutError: QueuePool limit of size 2 overflow 1 reached, connection timed out, timeout 2.00`,
"Real output, trimmed where marked. Requests 1 to 3 succeeded because the pool allows 2 + 1 = 3 connections; request 4 waited exactly the 2-second pool_timeout and failed."),
        p("**Break it on purpose** is the `LEAK=1` run itself, so use the remaining time to read it like an operator. Symptom: requests 4 to 6 return 500 after about 2.0 seconds, which equals `pool_timeout`, a number you set yourself. A latency that matches a configured timeout is a strong hint that something is waiting for a resource. Cause: the pool status shows 3 checked-out connections and none in the pool; Postgres shows 3 connections `idle in transaction`, meaning the client began a transaction (SQLAlchemy does this on first use) and never ended it. The healthy run shows 1 `idle` connection, returned to the pool and kept warm. Fix: close the session after the request with `async with SessionLocal() as session`, which is what the `LEAK=0` branch does. Prevention: the dependency is the only place sessions are created, a tiny-pool test asserts the checked-out count returns to zero, and Postgres has `idle_in_transaction_session_timeout` set so the damage is bounded."),
        p("A numeric follow-up: with `pool_size=2` and `max_overflow=1` the ceiling is 3 connections per process. If you ran this app with `uvicorn --workers 4`, the ceiling would be 4 x 3 = 12 against a server limit that `show max_connections` reports as 100 in the official image. Work out how many such processes it takes to hit 100 (answer: 34, since 33 x 3 = 99 and 34 x 3 = 102)."),
        code("bash",
`docker rm -f falab-pg
cd .. && rm -r lab3`,
"Cleanup. Stopping the container also removes it because of --rm; the explicit rm -f is a safety net."),
      ],
    },
    {
      id: "lab-4-settings-and-worker-timeout",
      title: "Lab 4: Fail fast on bad settings, then make gunicorn kill a worker",
      blocks: [
        callout("practice", "Lab 4 logistics", "Time: 20 to 25 minutes. Prerequisites: the Lab 1 virtualenv plus `pip install pydantic-settings gunicorn uvicorn-worker`, and curl. No Docker is needed: the container-networking half of this topic (localhost inside a container) I did not run, but the environment-mapping half is the same code path. Output below is real: gunicorn 27.0.1, uvicorn-worker 0.4.0, pydantic-settings 2.16.4."),
        p("Goal: see a settings mistake kill the process at boot with a readable error, then see gunicorn's heartbeat timeout kill a worker that blocked its event loop. You will observe a `Field required` crash when the variable name does not carry the prefix, a healthy app when it does, and a `WORKER TIMEOUT` followed by a replacement worker when `/block` runs."),
        list([
          "Create `lab4/config.py` and `lab4/main.py` from the files below.",
          "Run `DATABASE_URL=postgresql://x/y uvicorn main:app --port 8815`. The class expects `APP_DATABASE_URL`, so this should crash at import. Read the error.",
          "Run `APP_DATABASE_URL=postgresql://x/y gunicorn main:app -k uvicorn_worker.UvicornWorker -w 1 --timeout 3 -b 127.0.0.1:8815` in terminal A.",
          "In terminal B run `curl -s localhost:8815/health`, then `curl -s -m 12 -o /dev/null -w 'block: HTTP %{http_code} after %{time_total}s\\n' localhost:8815/block`, then `/health` again.",
          "Read terminal A: find the `WORKER TIMEOUT` line, the signal sent, and the new worker's pid.",
          "Break it on purpose in the next step, then clean up."
        ], true),
        code("python",
`from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="APP_")

    database_url: str
    debug: bool = False


settings = Settings()`,
"config.py. Settings read APP_DATABASE_URL and APP_DEBUG; the module-level instance means a bad environment fails when the module is imported."),
        code("python",
`import time

from fastapi import FastAPI

from config import settings

app = FastAPI(debug=settings.debug)


@app.get("/health")
async def health():
    return {"ok": True, "debug": settings.debug}


@app.get("/block")
async def block():
    time.sleep(8)
    return {"slept": 8}`,
"main.py. The async /block endpoint calls time.sleep(8), which stops the worker's heartbeat."),
        code("text",
`--- A: no prefix
pydantic_core._pydantic_core.ValidationError: 1 validation error for Settings
database_url
  Field required [type=missing, input_value={}, input_type=dict]
--- B: prefixed
{"ok":true,"debug":false}
block: HTTP 000 after 2.307723s
{"ok":true,"debug":false}

[CRITICAL] WORKER TIMEOUT (pid:54400)
[WARNING] Worker (pid:54400) was sent SIGABRT!
[INFO] Booting worker with pid: 54422
[INFO] Application startup complete.`,
"Real output, with timestamps and the master pid removed. The request died after 2.3 s rather than 3 s because the timeout counts from the worker last heartbeat, not from the start of the request."),
        p("**Break it on purpose.** Raise the cure that people reach for: restart gunicorn with `--timeout 30` and call `/block` again. Predict the result, then run it. I got `block: HTTP 200 after 8.007104s` and, for a `/health` call made half a second into it, `HTTP 200 after 7.548090s`, with no `WORKER TIMEOUT` in the log: the sleep now fits inside the 30 seconds, so nothing is killed, but health stalls for the rest of the 8 seconds exactly as in Lab 1. The timeout setting did not repair the blocking call; it only stopped the supervisor from noticing it. Symptom: slow health checks at idle CPU with no restarts in the log. Cause: the same blocked loop. Fix: the same as Lab 1. The lesson for operations is that `WORKER TIMEOUT` is a useful alarm, so tune it near the default and treat each one as a bug report."),
        p("The settings half teaches a different habit. The first crash happened before the server accepted a connection, and the message names the missing field. Compare with an app that reads `os.environ.get('DATABASE_URL')` at request time: it would boot, pass the health check and fail on the first query. Failing at import is cheaper for everyone. Try one more variation: set `APP_DEBUG=maybe` and read the error for a bad value; then put `APP_DEBUG=true` in a `.env` file and set `env_file='.env'` in `config.py` to confirm that a real environment variable still wins over the file."),
        code("bash",
`# Ctrl+C the gunicorn terminal (or: pkill -f "gunicorn main:app")
cd .. && rm -r lab4`,
"Cleanup. Gunicorn 27 also logs a control socket under ~/.gunicorn while it runs; I found nothing left there after stopping it."),
      ],
    },
    {
      id: "lab-5-contract-tests",
      title: "Lab 5: A contract test suite that catches a leak and a wrong handler",
      blocks: [
        callout("practice", "Lab 5 logistics", "Time: 20 to 30 minutes. Prerequisites: the Lab 1 virtualenv plus `pip install pytest httpx2`. No server, no Docker. Output below is real: pytest 9.2.0, FastAPI 0.168.3."),
        p("Goal: build the five tests I would put on any new FastAPI service (validation location, exact response keys, problem-details shape, same shape for unknown routes, dependency override), then break the app twice and watch the suite catch each mistake. You will observe five green tests, then one red test naming the leaked field, then one red test about the 404 shape."),
        list([
          "Create `lab5/main.py` and `lab5/test_contract.py` from the files below.",
          "Run `python -m pytest -q` and confirm five tests pass.",
          "Break it on purpose: in `main.py` change `response_model=UserOut` on the POST route to `response_model=UserDb`. Run the tests and read the assertion diff.",
          "Undo that. Now change `@app.exception_handler(StarletteHTTPException)` to `@app.exception_handler(HTTPException)`. Run the tests and find which test fails and which still passes.",
          "Undo that too and confirm all five pass again.",
          "Extension: add a test that a request with a 500-level failure returns the generic body, using `TestClient(app, raise_server_exceptions=False)`."
        ], true),
        code("python",
`from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException


class UserCreate(BaseModel):
    email: str
    password: str


class UserDb(BaseModel):
    id: int
    email: str
    hashed_password: str


class UserOut(BaseModel):
    id: int
    email: str


def get_clock() -> str:
    raise RuntimeError("real clock not available in tests")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.users = {}
    yield


app = FastAPI(lifespan=lifespan)


@app.exception_handler(StarletteHTTPException)
async def problem(request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        media_type="application/problem+json",
        content={"type": "about:blank", "title": str(exc.detail), "status": exc.status_code},
    )


@app.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, request: Request):
    user = UserDb(id=len(request.app.state.users) + 1, email=body.email, hashed_password="hash:" + body.password)
    request.app.state.users[user.id] = user
    return user


@app.get("/users/{user_id}", response_model=UserOut)
def get_user(user_id: int, request: Request):
    user = request.app.state.users.get(user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@app.get("/now")
def now(clock: Annotated[str, Depends(get_clock)]):
    return {"now": clock}`,
"main.py. Separate input, storage and output models; a lifespan that creates the store; a problem-details handler registered for the Starlette class; a dependency to override."),
        code("python",
`import pytest
from fastapi.testclient import TestClient

from main import app, get_clock


@pytest.fixture
def client():
    app.dependency_overrides[get_clock] = lambda: "2026-01-01T00:00:00Z"
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_validation_error_names_the_field(client):
    r = client.post("/users", json={"email": "a@b.co"})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "password"]


def test_response_has_exactly_the_public_keys(client):
    r = client.post("/users", json={"email": "a@b.co", "password": "s3cret!"})
    assert r.status_code == 201
    assert set(r.json()) == {"id", "email"}


def test_unknown_user_is_problem_json(client):
    r = client.get("/users/99")
    assert r.status_code == 404
    assert r.headers["content-type"] == "application/problem+json"
    assert set(r.json()) == {"type", "title", "status"}


def test_unknown_route_uses_the_same_shape(client):
    r = client.get("/nope")
    assert r.headers["content-type"] == "application/problem+json"


def test_dependency_override(client):
    assert client.get("/now").json() == {"now": "2026-01-01T00:00:00Z"}`,
"test_contract.py. The fixture overrides the clock, enters the TestClient context so lifespan runs, and clears the overrides afterwards."),
        code("text",
`--- green
.....                                                                    [100%]
5 passed in 0.39s
--- leaky (response_model=UserDb)
E       AssertionError: assert {'email', 'ha...ssword', 'id'} == {'email', 'id'}
E         Extra items in the left set:
E         'hashed_password'
FAILED test_contract.py::test_response_has_exactly_the_public_keys
1 failed, 4 passed in 0.28s
--- wrong handler class (HTTPException)
E       AssertionError: assert 'application/json' == 'application/problem+json'
FAILED test_contract.py::test_unknown_route_uses_the_same_shape
1 failed, 4 passed in 0.26s`,
"Real output, trimmed. Each deliberate mistake fails exactly one test, and the failure message names what is wrong."),
        p("Read the two failures as debugging exercises. In the first, symptom: a set comparison fails with 'hashed_password' in the extra items. Cause: the output model declares the field, so the filter lets it through. Fix: the dedicated `UserOut`. In the second, notice that `test_unknown_user_is_problem_json` still passes: the route raises FastAPI's `HTTPException`, so a handler registered for that class catches it. Only the framework-raised 404 for an unknown path, which is a Starlette `HTTPException`, escapes. A suite that tested only your own error paths would have stayed green and shipped two error formats. That is the argument for the unknown-route test."),
        code("bash",
`cd .. && rm -r lab5`,
"Cleanup."),
      ],
    },
    {
      id: "field-troubleshooting",
      title: "Field troubleshooting: five failures and how to read them",
      blocks: [
        p("These scenarios are patterns I would expect on a FastAPI service. Where a command output is quoted, it comes from the experiments in this guide; where I describe an output I did not capture, I say so. In each, the habit is the same: take one measurement that splits the problem space in half before touching code."),
        callout("example", "Scenario 1: /health times out while one report runs, CPU is idle", "Symptom: the load balancer marks pods unhealthy every few minutes; dashboards show CPU at 3 percent. First three commands: (1) `curl -s -o /dev/null -w '%{time_total}\\n' localhost:8000/health` while a report runs; a result near the report's duration means the loop is stuck, not the network. (2) `grep 'event loop lag' app.log`, if you run the lag probe from Lab 1; a line like 'event loop lag 3.00s' confirms it and gives the length. (3) a stack dump of the worker with py-spy (I did not run py-spy for this guide; the lag probe is what I verified) to see the exact blocking call. Root cause: a synchronous call such as `requests.get` or a sync DB driver inside `async def`. Fix: use an async client, make the function a plain `def`, or `await asyncio.to_thread(...)`; CPU work goes to a queue. Prevention: Ruff's ASYNC rules in CI, a concurrency test with one slow and one fast endpoint, and a loop-lag alert."),
        callout("example", "Scenario 2: new 422s after a dependency upgrade", "Symptom: after bumping Pydantic from 1.x to 2.x, a JSON endpoint that accepted a body now returns 422 with `type: missing`. First three commands: (1) `curl -si -X POST ... -d '{...}'` and read `loc`; here `['body', 'bio']`. (2) `pip list | grep -i pydantic` to confirm 2.x. (3) `grep -rn 'Optional\\[' app/ | grep -v '= None'` to find fields that are Optional without a default. Root cause: in v2 `Optional[str]` without a default is required; I reproduced `missing ('bio',)`. Fix: `bio: str | None = None`. Prevention: run the test suite with `-W error::DeprecationWarning` during migration, and keep a contract test that posts a minimal valid body to each endpoint."),
        callout("example", "Scenario 3: the browser shows a CORS error, curl shows a 500", "Symptom: the React app logs 'blocked by CORS policy: No Access-Control-Allow-Origin header', but the same endpoint worked an hour ago and nobody touched the CORS settings. First three commands: (1) `curl -si http://host/items -H 'Origin: https://app.example.com'`; a 500 with no allow-origin header is the tell, as in Lab 2. (2) `docker logs api --tail 50` for the traceback. (3) the preflight replay with `-X OPTIONS`; if it returns 200 with allow headers, CORS is configured correctly and the real request is the problem. Root cause: an unhandled exception, answered by the error layer outside the CORS middleware. Fix: fix the exception. Prevention: handlers for expected domain errors (they pass through the middleware stack and keep their CORS headers), alerts on 5xx rate per route, and an exact-origin test."),
        callout("example", "Scenario 4: the container restarts in a loop right after deploy", "Symptom: CrashLoopBackOff or a Compose restart loop. First three commands: (1) `docker logs api --tail 30`; look at whether the last line is 'Waiting for application startup.' followed by a traceback (lifespan failed) or an import error (before startup). (2) `docker compose exec api env | grep -i database` (or `docker compose config`) to see the environment the process really has. (3) `docker compose exec api python -c 'from app.config import Settings; print(Settings())'`. Root causes I have seen the logs for: `Field required` for `database_url` when the variable is `DATABASE_URL` but the class uses `env_prefix='APP_'` (reproduced in the settings section), and `ConnectionRefusedError` during lifespan when the URL points at localhost inside a container (reproduced the startup failure; I did not run Compose). Fix: set the prefixed variable and use the service name as host. Prevention: fail fast on startup, keep `.env.example` current, and make Compose use `depends_on` with a health check for the database."),
        callout("example", "Scenario 5: welcome emails stopped, signup still returns 201", "Symptom: no errors in the dashboard, support tickets about missing emails. First three commands: (1) read the handler: is `BackgroundTasks` a parameter, or constructed by hand (the async section shows a hand-built object that ran nothing). (2) `grep -n 'add_task(' -r app/` and look for calls like `add_task(send(x))` that call instead of schedule. (3) search server logs for 'Exception in ASGI application' right after a 201; a failing task logs a traceback after the response line, as in my run with a `ConnectionError`. Root cause: lost tasks (never attached), early calls, or tasks that failed with no retry. Fix: inject BackgroundTasks, pass the callable and its arguments separately, and move anything that must happen to a queue with retries and an outbox. Prevention: a test that asserts the side effect, queue depth and failure metrics, and an alert on job age."),
      ],
    },
  ],
  sources: [
    {
      "title": "FastAPI: Concurrency and async / await",
      "url": "https://fastapi.tiangolo.com/async/",
      "note": "Opened. Rules for def versus async def, the threadpool, and sub-dependencies."
    },
    {
      "title": "FastAPI: Dependencies with yield",
      "url": "https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/",
      "note": "Opened. Exit-code timing for request, function and lifespan scopes; no version numbers given."
    },
    {
      "title": "FastAPI: Handling Errors",
      "url": "https://fastapi.tiangolo.com/tutorial/handling-errors/",
      "note": "Opened. Why to register handlers for Starlette HTTPException, and the RequestValidationError override."
    },
    {
      "title": "FastAPI: Response Model",
      "url": "https://fastapi.tiangolo.com/tutorial/response-model/",
      "note": "Opened. Validate, document, serialise and filter; separate input and output models."
    },
    {
      "title": "FastAPI: CORS",
      "url": "https://fastapi.tiangolo.com/tutorial/cors/",
      "note": "Opened. Restrictive defaults and the rule about credentials and wildcards."
    },
    {
      "title": "FastAPI: Background Tasks",
      "url": "https://fastapi.tiangolo.com/tutorial/background-tasks/",
      "note": "Opened. When tasks run, sync or async, and when to prefer a tool like Celery."
    },
    {
      "title": "FastAPI: Testing Lifespan Events",
      "url": "https://fastapi.tiangolo.com/advanced/testing-lifespan/",
      "note": "Opened. The with TestClient pattern and overrides for lifespan dependencies."
    },
    {
      "title": "FastAPI: OAuth2 with Password, Bearer with JWT",
      "url": "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/",
      "note": "Opened. PyJWT, Argon2 through pwdlib, sub and exp claims, dummy-hash timing defence."
    },
    {
      "title": "Starlette: Middleware",
      "url": "https://starlette.dev/middleware/",
      "note": "Opened. The BaseHTTPMiddleware contextvars limitation and pure ASGI middleware."
    },
    {
      "title": "Pydantic: Strict Mode",
      "url": "https://pydantic.dev/docs/validation/latest/concepts/strict_mode/",
      "note": "Opened. Lax versus strict, three ways to enable it, and the Python versus JSON input difference."
    },
    {
      "title": "RFC 9457: Problem Details for HTTP APIs",
      "url": "https://www.rfc-editor.org/rfc/rfc9457.html",
      "note": "Opened. Members, the application/problem+json media type, and that it obsoletes RFC 7807."
    },
    {
      "title": "MDN: Cross-Origin Resource Sharing",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS",
      "note": "Opened. Preflight, what triggers it, and credentialed-request rules."
    },
    {
      "title": "SQLAlchemy 2.0: Asynchronous I/O (asyncio)",
      "url": "https://docs.sqlalchemy.org/en/20/orm/extensions/asyncio.html",
      "note": "Opened first 100,000 characters. expire_on_commit, lazy loading remedies, one session per task."
    },
    {
      "title": "Gunicorn settings reference",
      "url": "https://gunicorn.org/reference/settings/",
      "note": "Opened. Timeout default and meaning; workers guidance."
    },
    {
      "title": "Uvicorn: Deployment",
      "url": "https://uvicorn.dev/deployment/",
      "note": "Opened. Gunicorn with uvicorn workers, uvicorn-worker, reload versus workers, forwarded-allow-ips."
    },
    {
      "title": "Python: concurrent.futures ThreadPoolExecutor",
      "url": "https://docs.python.org/3/library/concurrent.futures.html",
      "note": "Opened. The default max_workers formula and its history."
    },
    {
      "title": "Ruff: blocking-http-call-in-async-function (ASYNC210)",
      "url": "https://docs.astral.sh/ruff/rules/blocking-http-call-in-async-function/",
      "note": "Opened. Rule ASYNC210, which flags blocking HTTP calls inside async functions."
    },
    {
      "title": "Stripe API reference: Errors",
      "url": "https://docs.stripe.com/api/errors",
      "note": "Opened. A production error object with type, code, message and param."
    }
  ],
}
