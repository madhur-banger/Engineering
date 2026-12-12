import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'fastapi-core',
  number: 33,
  title: 'FastAPI & Pydantic',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '⚡',
  blurb: 'Routing, validation, dependencies, async, and the errors you will see.',
  chains: [
    // ───────────────────────── 1. Routing and parameters ─────────────────────────
    {
      id: 'fa-params',
      title: 'Routing and where parameters come from',
      level: 'warmup',
      setup:
        "A screening call for a Python backend role. The interviewer opens a FastAPI file and starts with the basics of how a request maps to function arguments.",
      steps: [
        {
          id: 'fa-params-1',
          kind: 'open',
          interviewer:
            'A teammate asks how FastAPI decides whether a function argument is a path parameter, a query parameter, a header, a cookie or part of the JSON body. Explain the rules and what happens when the input is wrong.',
          modelAnswer:
            "FastAPI reads the signature and the type hints. If the name appears in the path template, like `{shop_id}`, it is a path parameter. A plain scalar such as `int`, `str` or `bool` that is not in the path becomes a query parameter. A Pydantic model becomes the JSON body. For anything else I say it explicitly with `Query`, `Path`, `Header`, `Cookie` or `Body`, ideally through `Annotated` so the default stays a normal default.\n\nTwo details people miss. `Header` converts underscores to hyphens, so `user_agent` reads `User-Agent`, and header names are case-insensitive. And if you declare two body models, FastAPI expects a JSON object keyed by parameter name instead of one flat object.\n\nValidation happens before my function runs. A bad type or a violated constraint produces a 422 with a `detail` list, and the handler is never called. That is also the main reason I prefer constraints in the signature, such as `Query(ge=1, le=100)`, over hand-written checks inside the handler.",
          keyPoints: [
            'Name in path template means path parameter',
            'Scalars default to query, Pydantic models to body',
            'Query, Header, Cookie, Body and Path make the source explicit',
            'Header converts underscores to hyphens',
            'Invalid input returns 422 before the handler runs',
          ],
          code: {
            lang: 'python',
            caption: 'One endpoint, five parameter sources.',
            source:
              'from typing import Annotated\n\nfrom fastapi import Cookie, FastAPI, Header, Query\nfrom pydantic import BaseModel\n\napp = FastAPI()\n\n\nclass ItemIn(BaseModel):\n    name: str\n    price: float\n\n\n@app.post("/shops/{shop_id}/items")\nasync def create_item(\n    shop_id: int,\n    item: ItemIn,\n    dry_run: bool = False,\n    limit: Annotated[int, Query(ge=1, le=100)] = 10,\n    user_agent: Annotated[str | None, Header()] = None,\n    session: Annotated[str | None, Cookie()] = None,\n):\n    return {"shop_id": shop_id, "dry_run": dry_run, "limit": limit}',
          },
        },
        {
          id: 'fa-params-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the header rule with a concrete request.',
          interviewer: 'A client runs the curl command below against this endpoint. What does it return?',
          code: {
            lang: 'python',
            source:
              '@app.get("/whoami")\nasync def whoami(x_token: Annotated[str | None, Header()] = None):\n    return {"token": x_token}\n\n# curl -H \'x-token: abc\' localhost:8000/whoami',
          },
          options: [
            {
              text: '{"token": null}, because the header is named x_token with an underscore',
              why: 'FastAPI converts underscores to hyphens for Header parameters, so x_token is looked up as x-token, and header names are case-insensitive.',
            },
            {
              text: '{"token": "abc"}',
              why: 'Correct. x_token maps to the header X-Token, and HTTP header names match case-insensitively.',
            },
            {
              text: '422, because Header needs convert_underscores=False',
              why: 'The default is convert_underscores=True, which is exactly what makes this work. The parameter is optional anyway.',
            },
            {
              text: '{"token": "abc"} only if the client sends the header as X_Token',
              why: 'Underscores are not valid for most proxies and are often dropped; FastAPI expects the hyphenated form.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-params-3',
          kind: 'code-fill',
          bridge: 'Right. Now add constraints in the signature rather than in the body of the function.',
          interviewer: 'Fill in the two helpers so the path id must be positive and the search text is capped at 50 characters.',
          lang: 'python',
          template:
            '@app.get("/items/{item_id}")\nasync def read(\n    item_id: Annotated[int, ___(gt=0)],\n    q: Annotated[str | None, ___(max_length=50)] = None,\n):\n    return {"item_id": item_id, "q": q}',
          blanks: [['Path'], ['Query']],
          explanation:
            'Path adds constraints to a path parameter and Query to a query parameter. Violations become a 422 whose loc starts with "path" or "query", and the function never runs.',
        },
        {
          id: 'fa-params-4',
          kind: 'code-bug',
          bridge: 'Now a classic. A frontend dev says GET /users/me returns a validation error, not the current user.',
          interviewer: 'Find the line that explains it.',
          hint: 'Which route can never be reached?',
          code: {
            lang: 'python',
            source:
              '@app.get("/users/{user_id}")\nasync def get_user(user_id: int):\n    return {"user_id": user_id}\n\n@app.get("/users/me")\nasync def get_me():\n    return {"user": "current"}',
          },
          bugLines: [5],
          explanation:
            'Routes are matched in declaration order. /users/me matches /users/{user_id} first, user_id becomes "me", int parsing fails and the client sees a 422. Fixed routes must be declared before parameterised routes that would also match them.',
          fixedSource:
            '@app.get("/users/me")\nasync def get_me():\n    return {"user": "current"}\n\n@app.get("/users/{user_id}")\nasync def get_user(user_id: int):\n    return {"user_id": user_id}',
        },
      ],
      takeaway:
        'The signature is the contract: path template, type and explicit Query/Header/Cookie/Body decide the source, validation runs before your code, and route order matters.',
    },

    // ───────────────────────── 2. Debug 422 ─────────────────────────
    {
      id: 'fa-debug-422',
      title: 'Debug: 422 Unprocessable Entity',
      level: 'warmup',
      setup:
        'A frontend developer pings you: the new endpoint returns 422 and they swear the payload is right. You are handed the raw response.',
      steps: [
        {
          id: 'fa-debug-422-1',
          kind: 'mcq',
          interviewer: 'Here is the curl output. What does it tell you, and what is your first move?',
          code: {
            lang: 'text',
            source:
              "$ curl -i -X POST localhost:8000/items -H 'Content-Type: application/json' -d '{\"name\":\"pen\",\"price\":\"free\"}'\nHTTP/1.1 422 Unprocessable Entity\ncontent-type: application/json\n\n{\"detail\":[{\"type\":\"float_parsing\",\"loc\":[\"body\",\"price\"],\"msg\":\"Input should be a valid number, unable to parse string as a number\",\"input\":\"free\"}]}",
          },
          options: [
            {
              text: 'A server bug. Open the application logs and look for the traceback.',
              why: 'A 422 is produced by request validation before the handler runs. There is no traceback because nothing crashed.',
            },
            {
              text: 'The client sent "free" for body.price. Read loc and msg, fix the payload or the declared type.',
              why: 'Correct. The first element of loc is where the value was read (body), the rest is the field path, msg says what was wrong, and input echoes the offending value.',
            },
            {
              text: 'A database constraint failed, so check the schema.',
              why: 'The database is not involved. The error comes from Pydantic validation inside FastAPI before any handler or query.',
            },
            {
              text: 'A CORS problem, so add the origin to the allow list.',
              why: 'CORS failures are blocked by the browser and never reach this response. This request came from curl and got a precise validation body.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-debug-422-2',
          kind: 'oneword',
          bridge: 'Good. Different request: the client says it sends JSON, but loc says ["query", "username"]. You want to see how FastAPI actually declared that parameter.',
          interviewer: 'Which built-in URL path serves the interactive Swagger UI where every parameter shows its declared location?',
          accepted: ['docs', '/docs', 'swagger', 'swagger ui'],
          explanation:
            'The /docs page, generated from /openapi.json, lists each parameter with its location (query, path, header, cookie, body). If username shows up under query, the code declared it as a bare scalar.',
        },
        {
          id: 'fa-debug-422-3',
          kind: 'code-bug',
          bridge: "Exactly. And that's what the code looks like.",
          interviewer: 'Which line is the root cause of loc being query instead of body?',
          code: {
            lang: 'python',
            source:
              'from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.post("/login")\nasync def login(username: str, password: str):\n    return {"ok": True}',
          },
          bugLines: [6],
          explanation:
            'Bare str parameters are query parameters, so the client must send /login?username=...&password=..., which also puts the password in access logs. For a JSON body, declare a Pydantic model such as LoginIn with username and password fields.',
          fixedSource:
            'from fastapi import FastAPI\nfrom pydantic import BaseModel\n\napp = FastAPI()\n\nclass LoginIn(BaseModel):\n    username: str\n    password: str\n\n@app.post("/login")\nasync def login(body: LoginIn):\n    return {"ok": True}',
        },
        {
          id: 'fa-debug-422-4',
          kind: 'open',
          bridge: 'Fixed. Now how do you stop the next 422 from costing an hour?',
          interviewer: 'What would you add to the codebase so 422s are quick to diagnose, and what must you be careful about in the error body?',
          modelAnswer:
            "First, a regression test that posts the bad payload with `TestClient` and asserts both the 422 status and the exact `loc`, so a change in where a parameter lives is caught in CI. Second, a handler for `RequestValidationError` that logs the method, path and the list of `loc` values with a request id. That turns 'the client says it is fine' into one log line.\n\nThe thing to be careful about is the `input` field. FastAPI echoes the offending value back, which for a login or payment endpoint can put passwords or card numbers into the response and into any log that captures bodies. So in my handler I return only `loc`, `msg` and `type`, and I log locations, not values.\n\nWhen debugging live I use `curl -v` to see the exact request that went out, compare with `/openapi.json`, which shows exactly where each parameter is declared. Beyond that, the contract is best kept honest with a generated client or schema checks so frontend and backend cannot drift.",
          keyPoints: [
            'Test asserts status and loc for the bad payload',
            'Custom RequestValidationError handler with logging',
            'Strip or avoid echoing input for sensitive fields',
            'curl -v and /openapi.json to compare request and contract',
          ],
          code: {
            lang: 'python',
            caption: 'Sanitized 422 handler that logs where, not what.',
            source:
              'import logging\n\nfrom fastapi import FastAPI, Request\nfrom fastapi.exceptions import RequestValidationError\nfrom fastapi.responses import JSONResponse\n\nlogger = logging.getLogger("api")\napp = FastAPI()\n\n\n@app.exception_handler(RequestValidationError)\nasync def on_validation_error(request: Request, exc: RequestValidationError):\n    errors = exc.errors()\n    logger.warning("422 %s %s loc=%s", request.method, request.url.path, [e["loc"] for e in errors])\n    return JSONResponse(\n        status_code=422,\n        content={"detail": [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in errors]},\n    )',
          },
        },
      ],
      takeaway:
        'A 422 is the client and contract talking, not a server crash: read loc then msg, confirm the declared location in /docs, and never echo sensitive input.',
    },

    // ───────────────────────── 3. Pydantic v2 models ─────────────────────────
    {
      id: 'fa-pydantic-models',
      title: 'Pydantic v2 models: Field, validators, computed fields, aliases',
      level: 'core',
      setup: 'The interviewer wants to see how fluent you are with Pydantic v2 beyond plain type hints.',
      steps: [
        {
          id: 'fa-pydantic-models-1',
          kind: 'open',
          interviewer:
            'Walk me through what Pydantic v2 gives you beyond type hints. Specifically Field, field and model validators, computed fields, aliases and model_dump.',
          modelAnswer:
            "`Field` carries per-field constraints and metadata, like `ge`, `min_length`, `alias` and `description`, and the description ends up in the OpenAPI docs. `field_validator` runs on one field and is where I normalise or check a single value. `model_validator(mode='after')` runs on the finished object, so it is the place for cross-field rules like check-out after check-in. In v2 an after-validator receives `self` and must return it.\n\nA `computed_field` on a property is included in `model_dump` and in the response schema, which is useful for derived values like totals without storing them. Aliases separate the wire name from the Python name; with `populate_by_name` both work on input, and `model_dump(by_alias=True)` produces the wire form.\n\n`model_dump` returns a dict, `model_dump_json` returns a string, and `model_validate` builds a model from a dict or, with `from_attributes`, from an object. My rule is to keep validators pure and cheap, and to put anything that needs I/O outside the model.",
          keyPoints: [
            'Field for constraints, alias and docs metadata',
            'field_validator for one field, model_validator for cross-field rules',
            'After-validator must return self',
            'computed_field appears in dumps and schema',
            'Aliases and model_dump(by_alias=True)',
          ],
          code: {
            lang: 'python',
            source:
              'from datetime import date\n\nfrom pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator\n\n\nclass Booking(BaseModel):\n    model_config = ConfigDict(populate_by_name=True)\n\n    guest_name: str = Field(min_length=1, alias="guestName")\n    rate: float = Field(gt=0)\n    check_in: date\n    check_out: date\n\n    @field_validator("guest_name")\n    @classmethod\n    def tidy(cls, v: str) -> str:\n        return v.strip().title()\n\n    @model_validator(mode="after")\n    def dates_in_order(self) -> "Booking":\n        if self.check_out <= self.check_in:\n            raise ValueError("check_out must be after check_in")\n        return self\n\n    @computed_field\n    @property\n    def nights(self) -> int:\n        return (self.check_out - self.check_in).days',
          },
        },
        {
          id: 'fa-pydantic-models-2',
          kind: 'mcq',
          bridge: 'Good. Predict the behaviour of a validator combined with lax coercion.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class U(BaseModel):\n    name: str\n    age: int = Field(ge=0)\n\n    @field_validator("name")\n    @classmethod\n    def clean(cls, v: str) -> str:\n        return v.strip().title()\n\n\nu = U(name="  ada ", age="36")\nprint(u.model_dump())',
          },
          options: [
            {
              text: "{'name': '  ada ', 'age': '36'}",
              why: 'Nothing is left raw. The validator runs and lax mode converts the numeric string to an int.',
            },
            {
              text: "{'name': 'Ada', 'age': 36}",
              why: 'Correct. The field validator strips and title-cases the name, and lax mode coerces "36" to the int 36 before the ge=0 check.',
            },
            {
              text: "{'name': 'Ada', 'age': '36'}",
              why: 'The name is cleaned but age is declared int, so lax validation produces an int, not a str.',
            },
            {
              text: 'ValidationError, because "36" is a str',
              why: 'In the default lax mode Pydantic accepts numeric strings for int fields. Only strict mode would reject it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-pydantic-models-3',
          kind: 'code-bug',
          bridge: 'Right. Now a bug a teammate hit when the frontend sends camelCase.',
          interviewer: 'This raises a ValidationError. Which line triggers it, and why?',
          code: {
            lang: 'python',
            source:
              'class Account(BaseModel):\n    user_id: int = Field(alias="userId")\n    email: str\n\nacct = Account(user_id=7, email="a@b.co")',
          },
          bugLines: [5],
          explanation:
            'When a field has an alias, Pydantic v2 only accepts the alias on input unless populate_by_name is enabled, so user_id=7 is reported as userId: Field required. Pass userId=7, or set model_config = ConfigDict(populate_by_name=True).',
          fixedSource:
            'class Account(BaseModel):\n    model_config = ConfigDict(populate_by_name=True)\n    user_id: int = Field(alias="userId")\n    email: str\n\nacct = Account(user_id=7, email="a@b.co")',
        },
        {
          id: 'fa-pydantic-models-4',
          kind: 'code-fill',
          bridge: 'Now the ORM side: turning a database object into a response with wire-friendly names.',
          interviewer: 'Complete the model so it can be built from an ORM object and dumped with camelCase names.',
          lang: 'python',
          template:
            'class UserOut(BaseModel):\n    model_config = ConfigDict(___=True)\n    id: int\n    display_name: str = Field(serialization_alias="displayName")\n\nout = UserOut.___(orm_user)\npayload = out.model_dump(___=True)',
          blanks: [['from_attributes'], ['model_validate'], ['by_alias']],
          explanation:
            'from_attributes lets model_validate read attributes from arbitrary objects (the v1 orm_mode). serialization_alias only applies when dumping by alias; FastAPI response models do that by default (response_model_by_alias=True).',
        },
        {
          id: 'fa-pydantic-models-5',
          kind: 'oneword',
          bridge: 'Last one, quick.',
          interviewer: 'Which Pydantic decorator, stacked on a property, makes a derived value appear in model_dump and the OpenAPI schema?',
          accepted: ['computed_field', '@computed_field'],
          explanation:
            'computed_field on a property includes the derived value in serialization and in the JSON schema, without storing it as an input field.',
        },
      ],
      takeaway:
        'Use Field for constraints, field_validator for one value, model_validator(mode="after") for cross-field rules (and return self), and remember aliases are input-only unless populate_by_name is set.',
    },

    // ───────────────────────── 4. Strict vs lax, v1 to v2 ─────────────────────────
    {
      id: 'fa-strict-v1v2',
      title: 'Strict vs lax validation and the v1 to v2 migration',
      level: 'deep',
      setup:
        'The interviewer is hiring someone to finish a Pydantic v1 to v2 upgrade of a FastAPI service and wants to see you know the sharp edges.',
      steps: [
        {
          id: 'fa-strict-v1v2-1',
          kind: 'open',
          interviewer:
            'What is the difference between lax and strict mode in Pydantic v2, and where would you turn strict on in a FastAPI service?',
          modelAnswer:
            "Lax is the default: Pydantic coerces compatible input, so the string `\"5\"` becomes the int `5` and `\"false\"` becomes `False`. Strict mode refuses to convert, so an int field only accepts an int. I enable it per model with `ConfigDict(strict=True)`, per field with `Field(strict=True)` or the `StrictInt` style types, or per call with `strict=True`.\n\nIn FastAPI I need to be careful. Path, query and header values are always strings on the wire, so strict on those would reject everything; that coercion is the point. For JSON bodies, strict can catch a client sending `\"price\": \"10\"` instead of a number, which is a real contract bug. But as I understand it FastAPI validates the already-parsed JSON as Python objects, so strict mode can also reject things JSON mode would accept, such as date strings. So I turn it on for money and id fields where silent coercion is dangerous, and I test the whole request path before enabling it model-wide.",
          keyPoints: [
            'Lax coerces compatible types, strict does not',
            'Strict can be set per model, per field or per call',
            'Query, path and header values are strings so strict cannot apply there',
            'Use strict where silent coercion hides contract bugs',
            'Test strict models through the real request path',
          ],
          code: {
            lang: 'python',
            source:
              'from pydantic import BaseModel, ConfigDict, Field\n\n\nclass Payment(BaseModel):\n    model_config = ConfigDict(strict=True)\n\n    amount_cents: int\n    currency: str = Field(min_length=3, max_length=3)',
          },
        },
        {
          id: 'fa-strict-v1v2-2',
          kind: 'mcq',
          bridge: 'Good. Predict lax coercion exactly.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class M(BaseModel):\n    a: int\n    b: bool\n\nm = M(a="5", b="false")\nprint(m)',
          },
          options: [
            {
              text: "a='5' b='false'",
              why: 'Pydantic validates and converts to the declared types, so the stored values are not the raw strings.',
            },
            {
              text: 'a=5 b=False',
              why: 'Correct. In lax mode "5" becomes 5 and the string "false" is accepted as the boolean False.',
            },
            {
              text: 'a=5 b=True',
              why: 'That would be Python truthiness of a non-empty string. Pydantic parses the text "false" as False instead.',
            },
            {
              text: 'ValidationError',
              why: 'Both values are in the accepted lax forms, so no error is raised. Strict mode would reject them.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-strict-v1v2-3',
          kind: 'code-bug',
          bridge: 'Now the migration trap that produces surprise 422s after the upgrade.',
          interviewer: 'In v1 this accepted Profile(name="Ada"). After upgrading to v2 it raises. Which line?',
          code: {
            lang: 'python',
            source:
              'from typing import Optional\nfrom pydantic import BaseModel\n\nclass Profile(BaseModel):\n    name: str\n    bio: Optional[str]\n\nProfile(name="Ada")',
          },
          bugLines: [6],
          explanation:
            'In v1, Optional[str] with no default implied a default of None. In v2, Optional only means None is an allowed value; a field without a default is required. Write bio: str | None = None. In FastAPI the symptom is a new 422 saying the field is required.',
          fixedSource:
            'from pydantic import BaseModel\n\nclass Profile(BaseModel):\n    name: str\n    bio: str | None = None\n\nProfile(name="Ada")',
        },
        {
          id: 'fa-strict-v1v2-4',
          kind: 'mcq',
          bridge: 'Another upgrade error from the same service.',
          interviewer: 'The app crashes on import with the error below. What is the right fix?',
          code: {
            lang: 'text',
            source:
              'pydantic.errors.PydanticImportError: `BaseSettings` has been moved to the `pydantic-settings` package.',
          },
          options: [
            {
              text: 'Install pydantic-settings and import BaseSettings from pydantic_settings.',
              why: 'Correct. In v2 settings management is a separate package with the same idea and a SettingsConfigDict.',
            },
            {
              text: 'Pin pydantic below 2 so the old import keeps working.',
              why: 'That avoids the migration rather than finishing it, and leaves you on an unsupported major version.',
            },
            {
              text: 'Replace BaseSettings with BaseModel and read os.environ by hand.',
              why: 'It works but throws away env parsing, prefixes and .env loading that pydantic-settings provides.',
            },
            {
              text: 'Rename the class to BaseConfig, which replaced it.',
              why: 'There is no such class. The replacement is a separate package, not a rename.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'fa-strict-v1v2-5',
          kind: 'oneword',
          bridge: 'Last one on renamed APIs.',
          interviewer: 'In v2, which method replaces the v1 .dict() for turning a model into a dict?',
          accepted: ['model_dump', 'model_dump()'],
          explanation:
            'model_dump replaces .dict() (and model_dump_json replaces .json()). The old names still exist in v2 as deprecated shims that emit warnings, so the migration can be done gradually.',
        },
      ],
      takeaway:
        'Lax coerces and strict does not; in v2 Optional no longer implies a default, BaseSettings moved out, and the v1 method names have v2 equivalents like model_dump and model_validate.',
    },

    // ───────────────────────── 5. response_model ─────────────────────────
    {
      id: 'fa-response-model',
      title: 'Debug: response_model leaks and 500s',
      level: 'core',
      setup:
        'Two incidents from the same API: a security review found password hashes in a response, and a deploy turned one endpoint into 500s.',
      steps: [
        {
          id: 'fa-response-model-1',
          kind: 'open',
          interviewer:
            'Your /users endpoint returns the ORM user object directly. Security flags that a password hash could leak. How do you structure the models, and what exactly does response_model do?',
          modelAnswer:
            "I split the models by purpose: a `UserCreate` for input that has the plain password, an internal DB model with `hashed_password`, and a `UserOut` that lists only what a client should see. Then I set `response_model=UserOut` on the route, or annotate the return type, which newer FastAPI versions also use.\n\n`response_model` does three things: it validates what I return, it filters out every field that is not in the output model, and it drives the OpenAPI schema. Filtering by allow-list is what protects me. `response_model_exclude` is a deny-list and fails open the day someone adds a new sensitive column, so I use it sparingly.\n\nFor ORM objects the output model needs `from_attributes=True` on my side if I call `model_validate` myself. I would also keep a test that fetches the user and asserts that `password` and `hashed_password` are absent from the JSON, because that is the regression that matters.",
          keyPoints: [
            'Separate input, internal and output models',
            'response_model validates, filters and documents',
            'Allow-list output beats response_model_exclude deny-list',
            'from_attributes for ORM objects',
            'Test that sensitive fields are absent',
          ],
          code: {
            lang: 'python',
            source:
              'class UserCreate(BaseModel):\n    email: str\n    password: str\n\n\nclass UserOut(BaseModel):\n    model_config = ConfigDict(from_attributes=True)\n    id: int\n    email: str\n\n\n@app.post("/users", response_model=UserOut, status_code=201)\nasync def create_user(body: UserCreate, db: DbDep):\n    user = User(email=body.email, hashed_password=hash_password(body.password))\n    db.add(user)\n    await db.commit()\n    await db.refresh(user)\n    return user',
          },
        },
        {
          id: 'fa-response-model-2',
          kind: 'code-bug',
          bridge: 'Show me you can spot the leak in review.',
          interviewer: 'Which line leaks the hash?',
          code: {
            lang: 'python',
            source:
              'class User(BaseModel):\n    id: int\n    email: str\n    hashed_password: str\n\n@app.get("/users/{user_id}", response_model=User)\nasync def get_user(user_id: int):\n    return USERS[user_id]',
          },
          bugLines: [6],
          explanation:
            'response_model=User reuses the internal model, which includes hashed_password, so the filter allows it through. The route needs a dedicated output model such as UserOut with only id and email.',
          fixedSource:
            'class UserOut(BaseModel):\n    id: int\n    email: str\n\n@app.get("/users/{user_id}", response_model=UserOut)\nasync def get_user(user_id: int):\n    return USERS[user_id]',
        },
        {
          id: 'fa-response-model-3',
          kind: 'mcq',
          bridge: 'Now the second incident. After a deploy GET /items/7 returns a bare 500.',
          interviewer: 'The log shows the error below. What is it telling you, and what is your first move?',
          code: {
            lang: 'text',
            source:
              "fastapi.exceptions.ResponseValidationError: 1 validation errors:\n  {'type': 'float_type', 'loc': ('response', 'price'), 'msg': 'Input should be a valid number', 'input': None}",
          },
          options: [
            {
              text: 'The client sent a bad request. Return a 4xx and ask them to fix it.',
              why: 'The loc starts with response, not body or query. The problem is in the data the server produced, which is a server-side bug.',
            },
            {
              text: 'The handler returned data that does not match response_model: price is None for a float field. Inspect row 7 and the model.',
              why: 'Correct. Response validation failed after the handler ran, so it surfaces as a 500. Check the data (a NULL price) against the declared type.',
            },
            {
              text: 'The database connection pool is exhausted.',
              why: 'Pool exhaustion shows up as a SQLAlchemy TimeoutError, not a ResponseValidationError with a field location.',
            },
            {
              text: 'FastAPI has a bug in 500 handling; upgrade the package.',
              why: 'The framework did exactly what it should: it refused to send data that violates the contract.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-response-model-4',
          kind: 'code-fill',
          bridge: 'Right, a nullable column met a non-nullable model. Fix the model, and omit the null from the payload.',
          interviewer: 'Fill in the blanks.',
          lang: 'python',
          template:
            'class ItemOut(BaseModel):\n    id: int\n    price: ___ = None\n\n@app.get("/items/{item_id}", response_model=ItemOut, response_model_exclude___=True)\nasync def get_item(item_id: int):\n    return await load_item(item_id)',
          blanks: [['float | None', 'Optional[float]', 'None | float'], ['_none', 'none']],
          explanation:
            'Declare the field as float | None with a None default so NULL is valid. response_model_exclude_none=True then drops null fields from the JSON, if the client prefers absent keys to nulls.',
        },
        {
          id: 'fa-response-model-5',
          kind: 'open',
          bridge: 'Good. Last angle: prevention.',
          interviewer: 'What would have caught both incidents before production?',
          modelAnswer:
            "For the leak, a contract test per route that creates a user with a known password and asserts the response keys equal exactly `{id, email}`. An exact key set also fails when someone later adds a field, which forces a conscious review. Code review gets easier too when the rule is that every route declares a dedicated output model.\n\nFor the 500, `ResponseValidationError` is always a data-versus-contract bug, so I want tests that hit each endpoint with realistic rows, including NULLs and empty lists, not just the happy fixture. I also try to generate or check the models against the real schema so a nullable column cannot be modelled as required.\n\nIn production I alert on the 5xx rate per route, and the traceback tells me the field and the offending input immediately. I would not catch the error and return the raw data, because that hides a contract violation from the people who need to fix it.",
          keyPoints: [
            'Exact key-set assertion on every response',
            'Tests with NULLs and edge-case rows',
            'Align model nullability with the schema',
            '5xx alerting per route',
          ],
          code: {
            lang: 'python',
            source:
              'def test_user_response_has_no_secrets(client):\n    resp = client.post("/users", json={"email": "a@b.co", "password": "s3cret!"})\n    assert resp.status_code == 201\n    assert set(resp.json()) == {"id", "email"}',
          },
        },
      ],
      takeaway:
        'response_model is an allow-list filter and a validator: use a dedicated output model to avoid leaks, and treat ResponseValidationError as a server-side data-versus-contract bug.',
    },

    // ───────────────────────── 6. Errors and status codes ─────────────────────────
    {
      id: 'fa-errors',
      title: 'Status codes, HTTPException and problem details',
      level: 'core',
      setup:
        'The interviewer wants a consistent error format across a team of ten engineers and asks how you would build it.',
      steps: [
        {
          id: 'fa-errors-1',
          kind: 'open',
          interviewer:
            'How would you design error handling for a FastAPI service so every error looks the same, including the RFC 9457 problem details format?',
          modelAnswer:
            "I use `HTTPException` for simple cases and a small hierarchy of domain exceptions for business rules, like `NotFound` or `Conflict`, raised from services without any HTTP knowledge. One handler per base class converts them into a response.\n\nFor the format I follow RFC 9457, which supersedes RFC 7807. The media type is `application/problem+json` and the body has `type`, `title`, `status`, `detail` and `instance`, plus extension members I need such as an error code or the field errors. Clients can then handle errors generically.\n\nI also override the handlers for `RequestValidationError` and for Starlette's `HTTPException` so 422s and unknown-route 404s use the same shape. And I add a catch-all for unexpected exceptions that logs the traceback with a request id and returns a generic 500 that does not leak internals. For status codes I stay disciplined: 201 on create, 204 on delete, 401 when the caller is not authenticated, 403 when authenticated but not allowed, 409 for conflicts, 422 for validation.",
          keyPoints: [
            'Domain exceptions plus handlers keep services HTTP-free',
            'RFC 9457 fields: type, title, status, detail, instance',
            'Media type application/problem+json',
            'Same shape for 422 and framework 404s',
            'Catch-all hides internals and logs with a request id',
          ],
          code: {
            lang: 'python',
            source:
              'class DomainError(Exception):\n    def __init__(self, status: int, title: str, detail: str, type_: str = "about:blank"):\n        self.status = status\n        self.title = title\n        self.detail = detail\n        self.type_ = type_\n\n\n@app.exception_handler(DomainError)\nasync def domain_error_handler(request: Request, exc: DomainError):\n    return JSONResponse(\n        status_code=exc.status,\n        media_type="application/problem+json",\n        content={\n            "type": exc.type_,\n            "title": exc.title,\n            "status": exc.status,\n            "detail": exc.detail,\n            "instance": request.url.path,\n        },\n    )',
          },
        },
        {
          id: 'fa-errors-2',
          kind: 'mcq',
          bridge: 'Good. Here is a gotcha I have seen in real code.',
          interviewer:
            'A teammate registers a custom handler for fastapi.HTTPException that returns problem+json. GET /does-not-exist still returns {"detail":"Not Found"}. Why?',
          options: [
            {
              text: 'Unknown routes are handled by the ASGI server, not the application.',
              why: 'Uvicorn does not generate this body. The Starlette router raises the 404 inside the app.',
            },
            {
              text: 'The router raises Starlette HTTPException, the parent class, and a handler registered for the FastAPI subclass does not match it.',
              why: 'Correct. FastAPI HTTPException subclasses Starlette HTTPException. Register the handler for starlette.exceptions.HTTPException to catch both.',
            },
            {
              text: 'Exception handlers only apply to routes that declare response_model.',
              why: 'Handlers are app-wide and independent of response_model.',
            },
            {
              text: 'Handlers must be registered before the routes are defined.',
              why: 'Registration order relative to routes does not matter, as long as it happens before serving requests.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-errors-3',
          kind: 'code-bug',
          bridge: 'Now spot this in review.',
          interviewer: 'A missing item should give a clean 404. In practice the client gets a 500. Which line?',
          code: {
            lang: 'python',
            source:
              'from fastapi import FastAPI, HTTPException\n\napp = FastAPI()\nITEMS = {1: "pen"}\n\n@app.get("/items/{item_id}")\nasync def read_item(item_id: int):\n    if item_id not in ITEMS:\n        raise HTTPException(status=404, detail="Item not found")\n    return {"item": ITEMS[item_id]}',
          },
          bugLines: [9],
          explanation:
            'The argument is status_code, not status. The wrong keyword raises TypeError while building the exception, which escapes as an unhandled error and becomes a 500, so the intended 404 never happens.',
          fixedSource:
            'raise HTTPException(status_code=404, detail="Item not found")',
        },
        {
          id: 'fa-errors-4',
          kind: 'code-fill',
          bridge: 'Good. Now status codes in decorators and the header an unauthenticated response needs.',
          interviewer: 'Fill in the blanks.',
          lang: 'python',
          template:
            '@app.post("/items", status_code=___)\nasync def create(item: ItemIn): ...\n\n@app.delete("/items/{item_id}", status_code=___)\nasync def delete(item_id: int): ...\n\nraise HTTPException(status_code=401, detail="Not authenticated", headers={"___": "Bearer"})',
          blanks: [
            ['201', 'status.HTTP_201_CREATED', 'HTTP_201_CREATED'],
            ['204', 'status.HTTP_204_NO_CONTENT', 'HTTP_204_NO_CONTENT'],
            ['WWW-Authenticate'],
          ],
          explanation:
            '201 Created for a successful create, 204 No Content for a delete with no body, and a 401 should carry a WWW-Authenticate header naming the scheme so clients know how to authenticate.',
        },
        {
          id: 'fa-errors-5',
          kind: 'oneword',
          bridge: 'One more quick one.',
          interviewer: 'Which HTTP status code means the caller is authenticated but not allowed to do this?',
          accepted: ['403', 'forbidden', '403 forbidden'],
          explanation:
            '403 Forbidden means identity is known but access is denied. 401 is for missing or invalid credentials, and it should carry WWW-Authenticate.',
        },
      ],
      takeaway:
        'Raise domain errors, convert them in handlers to one format (RFC 9457 problem details), register for the Starlette HTTPException parent, and keep status codes disciplined.',
    },

    // ───────────────────────── 7. Dependency injection ─────────────────────────
    {
      id: 'fa-depends',
      title: 'Debug: dependency not firing or cached unexpectedly',
      level: 'core',
      setup:
        'A report endpoint crashes in staging and the traceback mentions Depends. You are asked to untangle dependency injection for the team.',
      steps: [
        {
          id: 'fa-depends-1',
          kind: 'mcq',
          interviewer: 'Read this traceback bottom-up. What is going on?',
          code: {
            lang: 'text',
            source:
              'Traceback (most recent call last):\n  File "app/routes/reports.py", line 14, in report\n    items = list_items()\n  File "app/routes/items.py", line 9, in list_items\n    return db.query(Item).all()\nAttributeError: \'Depends\' object has no attribute \'query\'',
          },
          options: [
            {
              text: 'get_db returned the wrong type, so fix its return annotation.',
              why: 'The object is a Depends marker, not a wrong return value from get_db. get_db was never called.',
            },
            {
              text: 'list_items was called directly as a plain function, so FastAPI never resolved its Depends default and db is the marker object.',
              why: 'Correct. Dependencies are resolved only when FastAPI itself calls the endpoint. A direct call leaves the default value, a Depends object, in place.',
            },
            {
              text: 'The session was closed before the query ran.',
              why: 'A closed session would raise a SQLAlchemy error about the session or connection, not an attribute error on Depends.',
            },
            {
              text: 'The FastAPI version is too old to support Depends in sync functions.',
              why: 'Depends works with sync and async functions in every supported version.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-depends-2',
          kind: 'mcq',
          bridge: 'Right. While we are in dependencies, predict how caching behaves.',
          interviewer: 'The first request hits /x on a fresh process. What does it return?',
          code: {
            lang: 'python',
            source:
              'calls: list[int] = []\n\ndef counter() -> int:\n    calls.append(1)\n    return len(calls)\n\ndef doubled(n: Annotated[int, Depends(counter)]) -> int:\n    return n * 2\n\n@app.get("/x")\ndef x(a: Annotated[int, Depends(counter)], b: Annotated[int, Depends(doubled)]):\n    return {"a": a, "b": b, "calls": len(calls)}',
          },
          options: [
            {
              text: '{"a": 1, "b": 4, "calls": 2}',
              why: 'That would happen with use_cache=False. By default the result of counter is cached for the rest of the request.',
            },
            {
              text: '{"a": 1, "b": 2, "calls": 1}',
              why: 'Correct. counter runs once, a is 1, and doubled reuses the cached 1, so b is 2 and calls is 1.',
            },
            {
              text: '{"a": 1, "b": 1, "calls": 1}',
              why: 'b is doubled(n) which multiplies the cached value 1 by 2, giving 2, not 1.',
            },
            {
              text: '{"a": 1, "b": 2, "calls": 2}',
              why: 'calls would be 2 only if counter ran twice. With the per-request cache it ran once.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-depends-3',
          kind: 'code-bug',
          bridge: 'Good. Now the code behind the traceback.',
          interviewer: 'Which line caused the AttributeError, and what is the root cause?',
          code: {
            lang: 'python',
            source:
              '@app.get("/items")\ndef list_items(db: Session = Depends(get_db)):\n    return db.query(Item).all()\n\n@app.get("/report")\ndef report(db: Session = Depends(get_db)):\n    items = list_items()\n    return {"count": len(items)}',
          },
          bugLines: [7],
          explanation:
            'Calling an endpoint function directly bypasses FastAPI, so list_items receives its default, the Depends object, as db. Extract the logic into a plain function that takes the session, such as fetch_items(db), and call it from both endpoints.',
          fixedSource:
            'def fetch_items(db: Session):\n    return db.query(Item).all()\n\n@app.get("/items")\ndef list_items(db: Session = Depends(get_db)):\n    return fetch_items(db)\n\n@app.get("/report")\ndef report(db: Session = Depends(get_db)):\n    return {"count": len(fetch_items(db))}',
        },
        {
          id: 'fa-depends-4',
          kind: 'code-fill',
          bridge: 'Now how do you test endpoints without a real database?',
          interviewer: 'Complete the test.',
          lang: 'python',
          template:
            'async def override_get_db():\n    yield FakeSession()\n\ndef test_list_items():\n    app.dependency_overrides[___] = ___\n    try:\n        resp = TestClient(app).get("/items")\n    finally:\n        app.dependency_overrides.___()\n    assert resp.status_code == 200',
          blanks: [['get_db'], ['override_get_db'], ['clear']],
          explanation:
            'dependency_overrides is keyed by the original dependency callable and maps to the replacement. It lives on the app object, so it must be cleared, ideally in a fixture teardown, or it leaks into other tests.',
        },
        {
          id: 'fa-depends-5',
          kind: 'open',
          bridge: 'Good. Pull it together for a new teammate.',
          interviewer:
            'Explain how dependency injection works end to end: sub-dependencies, caching, yield dependencies for a DB session, and how you would test and debug it.',
          modelAnswer:
            "A dependency is any callable declared with `Depends`. FastAPI builds a graph per request: it resolves sub-dependencies first, calls each callable with its own resolved arguments, and passes results into the endpoint. By default a dependency used several times in one request runs once, because the result is cached for that request. I opt out with `use_cache=False` when I really want a fresh value.\n\nA dependency with `yield` is the pattern for resources: setup before the yield, the yielded value is injected, and cleanup after the yield. That is where the DB session lives. In current FastAPI the cleanup runs after the response is sent, and `Depends(scope=\"function\")` closes it earlier, but that timing changed in 0.106 and again in 0.118, so I check my version before touching the session from a background task.\n\nFor tests I override with `app.dependency_overrides[get_db] = fake` and clear it in a fixture. For debugging, if something looks un-injected, I `print(type(arg))` or drop a `breakpoint()` in the endpoint: a `Depends` object means the function was called manually. And I keep business logic in plain functions that take their dependencies as arguments.",
          keyPoints: [
            'Per-request graph with sub-dependencies resolved first',
            'Results cached per request unless use_cache=False',
            'yield dependencies give setup and cleanup around the endpoint',
            'dependency_overrides for tests, cleared afterwards',
            'Plain service functions never call endpoints directly',
          ],
          code: {
            lang: 'python',
            source:
              'from collections.abc import AsyncIterator\nfrom typing import Annotated\n\nfrom fastapi import Depends\nfrom sqlalchemy.ext.asyncio import AsyncSession\n\n\nasync def get_db() -> AsyncIterator[AsyncSession]:\n    async with SessionLocal() as session:\n        yield session\n\n\nDbDep = Annotated[AsyncSession, Depends(get_db)]',
          },
        },
      ],
      takeaway:
        'FastAPI only resolves Depends when it calls the endpoint; dependencies are cached per request, yield gives cleanup, and plain service functions plus dependency_overrides keep it testable.',
    },

    // ───────────────────────── 8. Security ─────────────────────────
    {
      id: 'fa-security',
      title: 'OAuth2 bearer, JWT validation, API keys and scopes',
      level: 'core',
      setup: 'The interviewer is probing how you secure a first-party API with FastAPI.',
      steps: [
        {
          id: 'fa-security-1',
          kind: 'open',
          interviewer:
            'Walk me through OAuth2 password flow with bearer JWTs in FastAPI: the login endpoint, how requests are authenticated, and what you return on failure.',
          modelAnswer:
            "I add a `/token` endpoint that takes `OAuth2PasswordRequestForm`, verifies the password against a slow hash like argon2 or bcrypt, and returns an `access_token` and `token_type: bearer`. `OAuth2PasswordBearer(tokenUrl='token')` is the scheme dependency: it pulls the token from the Authorization header and also makes Swagger show an Authorize button.\n\nThen a `get_current_user` dependency decodes the JWT with a pinned algorithm list, checks expiry and, where relevant, `iss` and `aud`, then loads the user. Every protected route just depends on it, so auth is one line per route or one `dependencies=[...]` on a router.\n\nOn failure I return 401 with a `WWW-Authenticate: Bearer` header for missing or invalid tokens, and 403 when the user is known but lacks permission. For production I keep tokens short-lived, use refresh tokens or a proper identity provider, and note that the password grant is discouraged in newer OAuth guidance outside first-party apps. I never put secrets in the JWT payload since it is only signed, not encrypted.",
          keyPoints: [
            'OAuth2PasswordRequestForm login returning a bearer token',
            'OAuth2PasswordBearer dependency extracts the token',
            'Decode with pinned algorithms and checked expiry',
            '401 with WWW-Authenticate versus 403',
            'JWT payload is signed, not encrypted',
          ],
          code: {
            lang: 'python',
            source:
              'oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")\n\n\n@app.post("/token")\nasync def login(form: Annotated[OAuth2PasswordRequestForm, Depends()]):\n    user = await authenticate(form.username, form.password)\n    if user is None:\n        raise HTTPException(\n            status_code=401,\n            detail="Incorrect username or password",\n            headers={"WWW-Authenticate": "Bearer"},\n        )\n    return {"access_token": create_token(user.id), "token_type": "bearer"}\n\n\nasync def get_current_user(token: Annotated[str, Depends(oauth2_scheme)]) -> User:\n    try:\n        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"], audience="my-api")\n    except jwt.InvalidTokenError:\n        raise HTTPException(\n            status_code=401,\n            detail="Invalid token",\n            headers={"WWW-Authenticate": "Bearer"},\n        )\n    return await load_user(int(payload["sub"]))',
          },
        },
        {
          id: 'fa-security-2',
          kind: 'mcq',
          bridge: 'Good. Here is what decoding does and does not do.',
          interviewer:
            'jwt.decode(token, key, algorithms=["HS256"]) succeeds. Which of these is still your responsibility?',
          options: [
            {
              text: 'Verifying the signature against the key.',
              why: 'The library does this by default when you pass a key and do not disable verification.',
            },
            {
              text: 'Checking that the token has not expired.',
              why: 'The exp claim is validated by default in PyJWT, and an expired token raises ExpiredSignatureError.',
            },
            {
              text: 'Checking that the user still exists, is active and was not revoked or deprovisioned.',
              why: 'Correct. A valid signature only proves the token was issued by you earlier. Account state and revocation live in your data and need an explicit check.',
            },
            {
              text: 'Rejecting tokens whose header claims a different algorithm than the list.',
              why: 'Pinning algorithms makes the library reject a mismatching alg, so this is handled when you pass the list.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'fa-security-3',
          kind: 'code-bug',
          bridge: 'Now a line I have found in real repos after a debugging session.',
          interviewer: 'Which line quietly disables authentication?',
          code: {
            lang: 'python',
            source:
              'import os\nimport jwt\n\nSECRET_KEY = os.environ["SECRET_KEY"]\n\ndef decode_token(token: str) -> dict:\n    return jwt.decode(token, SECRET_KEY, algorithms=["HS256"], options={"verify_signature": False})',
          },
          bugLines: [7],
          explanation:
            'verify_signature False accepts any token, including forged ones with arbitrary claims. It is often added to inspect a token while debugging and never removed. Delete the options argument; inspect tokens with jwt.decode(..., options={"verify_signature": False}) only in a throwaway shell.',
          fixedSource:
            'def decode_token(token: str) -> dict:\n    return jwt.decode(token, SECRET_KEY, algorithms=["HS256"])',
        },
        {
          id: 'fa-security-4',
          kind: 'code-fill',
          bridge: 'Good. Now scopes.',
          interviewer: 'Complete the code so the route requires the items:read scope.',
          lang: 'python',
          template:
            'async def get_current_user(security_scopes: ___, token: Annotated[str, Depends(oauth2_scheme)]) -> User:\n    ...\n\n@app.get("/items")\nasync def list_items(user: Annotated[User, ___(get_current_user, scopes=["items:read"])]):\n    return await items_for(user)',
          blanks: [['SecurityScopes'], ['Security']],
          explanation:
            'Security is Depends plus a list of required scopes. Inside the dependency, SecurityScopes exposes the scopes accumulated from the whole dependency chain so you can compare them with the token scopes and return 403 when one is missing.',
        },
        {
          id: 'fa-security-5',
          kind: 'oneword',
          bridge: 'Last one, on API keys.',
          interviewer: 'Which standard-library function should compare a submitted API key with the stored one to avoid timing leaks?',
          accepted: ['compare_digest', 'secrets.compare_digest', 'hmac.compare_digest'],
          explanation:
            'secrets.compare_digest (also hmac.compare_digest) compares in constant time relative to the content, whereas == can return early on the first differing byte. Better still, store only a hash of the key.',
        },
      ],
      takeaway:
        'Use the bearer scheme dependency, decode JWTs with pinned algorithms and real verification, return 401 versus 403 correctly, and check account state yourself.',
    },

    // ───────────────────────── 9. CORS ─────────────────────────
    {
      id: 'fa-debug-cors',
      title: 'Debug: a CORS error that looks like a network error',
      level: 'core',
      setup:
        'A React app on localhost:3000 calls a FastAPI service on localhost:8000. The console is red and the Network tab shows a failed request.',
      steps: [
        {
          id: 'fa-debug-cors-1',
          kind: 'mcq',
          interviewer: 'This is the console error. What does it mean, and what do you do first?',
          code: {
            lang: 'text',
            source:
              "Access to fetch at 'http://localhost:8000/items' from origin 'http://localhost:3000' has been blocked by CORS policy: Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.",
          },
          options: [
            {
              text: 'The server is down, so restart it.',
              why: 'If it were down you would see a connection refused or net::ERR error, not a message about a preflight response.',
            },
            {
              text: 'The browser sent a preflight OPTIONS request and the response lacked Access-Control-Allow-Origin. Inspect that OPTIONS response.',
              why: 'Correct. The browser enforces CORS. The server may well be fine for other clients, but the preflight response is what the browser judges.',
            },
            {
              text: 'Set mode: "no-cors" in fetch to make the error go away.',
              why: 'That produces an opaque response you cannot read. It hides the error rather than fixing the server configuration.',
            },
            {
              text: 'Add an Access-Control-Allow-Origin header in the React app.',
              why: 'These are response headers that the server must send. Setting them on the request does nothing.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-debug-cors-2',
          kind: 'mcq',
          bridge: 'Good. How do you reproduce what the browser saw, without the browser?',
          interviewer: 'Which command reproduces the preflight request?',
          options: [
            {
              text: 'curl -i http://localhost:8000/items',
              why: 'A plain GET without an Origin header triggers no CORS logic, so the server will not send CORS headers and you learn nothing.',
            },
            {
              text: 'Open the URL in Postman, which also enforces CORS.',
              why: 'Postman does not enforce CORS, so it succeeds even when the browser is blocked and hides the problem.',
            },
            {
              text: "curl -i -X OPTIONS http://localhost:8000/items -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: POST'",
              why: 'Correct. It mimics the preflight and lets you read the status and Access-Control-Allow-* headers the server returns.',
            },
            {
              text: 'Run the browser with web security disabled and retry.',
              why: 'That bypasses the check you are trying to debug, so it cannot show what the server returns.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'fa-debug-cors-3',
          kind: 'code-bug',
          bridge: 'The preflight came back as 400 Disallowed CORS origin. Here is the config.',
          interviewer: 'Which line is wrong?',
          code: {
            lang: 'python',
            source:
              'app.add_middleware(\n    CORSMiddleware,\n    allow_origins=["http://localhost:3000/"],\n    allow_methods=["*"],\n    allow_headers=["*"],\n)',
          },
          bugLines: [3],
          explanation:
            'An origin is scheme, host and port with no path. The browser sends Origin: http://localhost:3000, which does not match the entry with a trailing slash, so the preflight is rejected and no allow headers are returned.',
          fixedSource:
            'app.add_middleware(\n    CORSMiddleware,\n    allow_origins=["http://localhost:3000"],\n    allow_methods=["*"],\n    allow_headers=["*"],\n)',
        },
        {
          id: 'fa-debug-cors-4',
          kind: 'open',
          bridge: 'Fixed. Two harder variants show up in production.',
          interviewer:
            'Variant one: it works until the handler throws, then the browser reports a CORS error instead of a 500. Variant two: the team wants cookies, so someone proposes allow_origins=["*"] with allow_credentials=True. Explain both.',
          modelAnswer:
            "For variant one, the CORS headers are added by the CORS middleware. Unhandled exceptions are turned into a 500 by the outermost server error layer, which sits outside the middleware stack, so that response can lack CORS headers. The browser then hides the real status behind a CORS message. The tell is in the Network tab: the request shows a 500, or the server log has a traceback. I'd confirm with `curl -i -H 'Origin: http://localhost:3000'` and fix the underlying exception, ideally by handling errors so they pass through normal handlers.\n\nFor variant two, the spec says a credentialed response cannot use a wildcard origin. Browsers reject it, and as I recall Starlette works around it by echoing back the request Origin, which means any website can then make credentialed calls. So the answer is an explicit allow-list of origins from settings, plus thinking about SameSite cookies and CSRF.\n\nIn middleware order, the last one added is outermost. I keep CORS outermost so even auth rejections carry the headers.",
          keyPoints: [
            '500 responses from the outer error layer can lack CORS headers',
            'Check the Network tab status and server logs, and curl with Origin',
            'Credentials cannot be combined with a wildcard origin',
            'Use an explicit origin allow-list from settings',
            'Last added middleware is outermost',
          ],
          code: {
            lang: 'python',
            source:
              'app.add_middleware(\n    CORSMiddleware,\n    allow_origins=settings.cors_origins,\n    allow_credentials=True,\n    allow_methods=["GET", "POST", "PUT", "DELETE"],\n    allow_headers=["Authorization", "Content-Type"],\n)',
          },
        },
      ],
      takeaway:
        'CORS is enforced by the browser on the preflight response; reproduce it with curl and an Origin header, match origins exactly, and remember a 500 can masquerade as a CORS error.',
    },

    // ───────────────────────── 10. Blocking in async ─────────────────────────
    {
      id: 'fa-debug-blocking',
      title: 'Debug: a blocking call in async def freezes the app',
      level: 'deep',
      setup:
        'In production, /health starts timing out for several seconds whenever someone hits /report. CPU stays near idle.',
      steps: [
        {
          id: 'fa-debug-blocking-1',
          kind: 'open',
          interviewer:
            'Health checks fail while a report request is in flight and CPU is around 3 percent. What do you suspect, and how do async def and def endpoints differ here?',
          modelAnswer:
            "Low CPU plus a stalled unrelated endpoint points to a blocked event loop. An `async def` endpoint runs on the event loop thread, so if it calls something synchronous like `requests.get`, `time.sleep` or a sync DB driver, nothing else on that worker can progress until it returns, including `/health`.\n\nA plain `def` endpoint is different: FastAPI runs it in a threadpool, so a blocking call there ties up one thread, not the loop. The pool is limited, roughly 40 threads by default, so many slow sync requests can still queue, but the loop stays responsive.\n\nSo the rule is: inside `async def`, only `await` async libraries; if you must call blocking code, either make the endpoint `def` or push the call into a thread with `asyncio.to_thread`. CPU-bound work is different again, since threads share the GIL, so that belongs in a process pool or a queue worker. More uvicorn workers would only mask the symptom by multiplying how many loops can be blocked.",
          keyPoints: [
            'async def runs on the event loop, so blocking calls stall everything',
            'def endpoints run in a threadpool of limited size',
            'Use async libraries, to_thread, or a plain def',
            'CPU-bound work needs processes or a queue',
            'More workers hides the problem',
          ],
          code: {
            lang: 'python',
            caption: 'Both endpoints do the same work; only one blocks the loop.',
            source:
              'import time\n\n@app.get("/bad")\nasync def bad():\n    time.sleep(5)  # blocks the loop\n    return {"ok": True}\n\n@app.get("/ok")\ndef ok():\n    time.sleep(5)  # blocks one worker thread only\n    return {"ok": True}',
          },
        },
        {
          id: 'fa-debug-blocking-2',
          kind: 'mcq',
          bridge: 'Good hypothesis. How do you prove it?',
          interviewer: 'Which evidence best confirms a blocked event loop in the live process?',
          options: [
            {
              text: 'Scale to more workers and see if /health recovers.',
              why: 'Recovery would hint at the cause but proves nothing, and it multiplies resource use while the bug remains.',
            },
            {
              text: 'Raise the uvicorn keep-alive timeout.',
              why: 'Keep-alive only governs idle connections. It does not change how long a handler can block the loop.',
            },
            {
              text: 'Run py-spy dump --pid <pid> during the stall and read the main thread stack, or run with asyncio debug mode to log slow callbacks.',
              why: 'Correct. py-spy shows the main thread sitting inside the blocking call, such as time.sleep or a socket recv in requests. Asyncio debug mode logs callbacks that run too long.',
            },
            {
              text: 'Check the DB connection pool size.',
              why: 'Pool exhaustion shows up as connection timeout errors and is not tied to unrelated endpoints stalling at low CPU.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'fa-debug-blocking-3',
          kind: 'code-bug',
          bridge: 'py-spy shows the main thread inside requests. Here is the handler.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'import requests\n\n@app.get("/report")\nasync def report():\n    resp = requests.get("https://slow.example.com/data", timeout=10)\n    return resp.json()',
          },
          bugLines: [5],
          explanation:
            'requests is synchronous. Inside async def it blocks the single event loop thread for the full duration of the call, up to the 10 second timeout, freezing every other request on that worker. Use httpx.AsyncClient with await, or declare the endpoint with def.',
          fixedSource:
            'import httpx\n\n@app.get("/report")\nasync def report():\n    async with httpx.AsyncClient(timeout=10) as client:\n        resp = await client.get("https://slow.example.com/data")\n    return resp.json()',
        },
        {
          id: 'fa-debug-blocking-4',
          kind: 'code-fill',
          bridge: 'Some work has no async library, like rendering a PDF. How do you keep the loop free?',
          interviewer: 'Fill in the blank.',
          lang: 'python',
          template:
            'import asyncio\n\n@app.post("/render")\nasync def render(doc: Doc):\n    pdf = await asyncio.___(render_pdf, doc)\n    return Response(pdf, media_type="application/pdf")',
          blanks: [['to_thread']],
          explanation:
            'asyncio.to_thread runs the blocking function in a worker thread and lets the loop continue. For CPU-heavy work this still contends for the GIL, so a process pool or a queue is better.',
        },
        {
          id: 'fa-debug-blocking-5',
          kind: 'open',
          bridge: 'Good. How do you stop this from shipping again?',
          interviewer: 'What guardrails would you add so a blocking call in async code is caught before or soon after release?',
          modelAnswer:
            "At lint time I enable ruff's async rules, which flag known blocking calls such as `requests` and `time.sleep` inside `async def`. That catches the common cases in CI for free.\n\nIn tests I run a load test or a simple concurrency test that fires a slow endpoint and a fast one together and asserts the fast one still answers within a small budget. It is cheap and directly encodes the bug.\n\nIn production I want an event-loop lag metric, for example a task that sleeps 100 ms in a loop and records how late it wakes, and an alert when lag exceeds a few hundred milliseconds. Per-route latency percentiles alone show the symptom without pointing at the cause. During an incident I use `py-spy dump` or asyncio debug mode with `PYTHONASYNCIODEBUG=1`.\n\nFinally, for conventions: HTTP clients are async by default, sync-only libraries go behind `to_thread` or `def` endpoints, and heavy compute goes to a worker queue.",
          keyPoints: [
            'Ruff async rules in CI',
            'Concurrency test: slow and fast endpoint together',
            'Event-loop lag metric with an alert',
            'py-spy and asyncio debug mode during incidents',
            'Team convention for sync libraries and CPU work',
          ],
          code: {
            lang: 'python',
            caption: 'Loop-lag probe exported as a metric.',
            source:
              'import asyncio\nimport time\n\nasync def monitor_loop_lag(report, interval: float = 0.1):\n    while True:\n        start = time.perf_counter()\n        await asyncio.sleep(interval)\n        report(time.perf_counter() - start - interval)',
          },
        },
      ],
      takeaway:
        'Blocking calls in async def stall the whole event loop at low CPU; confirm with py-spy, fix with async libraries, def endpoints or to_thread, and guard with lint and a loop-lag metric.',
    },

    // ───────────────────────── 11. Background tasks ─────────────────────────
    {
      id: 'fa-debug-background',
      title: 'Debug: background task never runs, and BackgroundTasks vs a queue',
      level: 'core',
      setup: 'After a release, new users stop getting welcome emails. Signup still returns 201 and the logs show no errors.',
      steps: [
        {
          id: 'fa-debug-background-1',
          kind: 'mcq',
          interviewer: 'This is the signup handler. What is wrong?',
          code: {
            lang: 'python',
            source:
              '@app.post("/signup", status_code=201)\nasync def signup(body: SignupIn):\n    user = await create_user(body)\n    tasks = BackgroundTasks()\n    tasks.add_task(send_welcome_email, user.email)\n    return {"id": user.id}',
          },
          options: [
            {
              text: 'A manually created BackgroundTasks is never attached to the response, so FastAPI never runs it.',
              why: 'Correct. Tasks run only if the injected BackgroundTasks parameter, or one passed to a Response via background=, is used. A freshly constructed object is just discarded.',
            },
            {
              text: 'BackgroundTasks only works with sync def endpoints.',
              why: 'It works with both sync and async endpoints, and the task function itself may be sync or async.',
            },
            {
              text: 'send_welcome_email must be a coroutine function to be scheduled.',
              why: 'Either a normal function or a coroutine function is accepted. Sync ones run in the threadpool.',
            },
            {
              text: 'The task runs, but the 201 status code cancels it.',
              why: 'The status code has no effect. Tasks run after the response is sent regardless of a 2xx status.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'fa-debug-background-2',
          kind: 'code-bug',
          bridge: 'They injected it correctly in another endpoint, but that one behaves oddly too: the response is slow and the email is sent before the user commit finishes.',
          interviewer: 'Which line?',
          code: {
            lang: 'python',
            source:
              '@app.post("/signup", status_code=201)\nasync def signup(body: SignupIn, tasks: BackgroundTasks):\n    user = await create_user(body)\n    tasks.add_task(send_welcome_email(user.email))\n    return {"id": user.id}',
          },
          bugLines: [4],
          explanation:
            'add_task takes the function and its arguments separately. Writing send_welcome_email(user.email) calls it immediately: a sync function blocks the request, an async one creates a coroutine that is never awaited. Pass the callable: tasks.add_task(send_welcome_email, user.email).',
          fixedSource:
            'tasks.add_task(send_welcome_email, user.email)',
        },
        {
          id: 'fa-debug-background-3',
          kind: 'mcq',
          bridge: 'Good. Now the task is scheduled properly but the email still fails sometimes.',
          interviewer: 'The task raises an exception after the response was sent. What does the client see, and where is the evidence?',
          options: [
            {
              text: 'The client gets a 500 because the task failed.',
              why: 'The response has already been sent, so the client cannot be told about a later failure.',
            },
            {
              text: 'The client already got its 201. The error appears only in the server logs, with no automatic retry.',
              why: 'Correct. Background tasks have no result channel, retries or persistence. Failures are visible only in logs or monitoring.',
            },
            {
              text: 'FastAPI retries the task three times by default.',
              why: 'There is no retry mechanism in BackgroundTasks. Retries need a real task queue.',
            },
            {
              text: 'The exception is silently swallowed and appears nowhere.',
              why: 'The exception propagates up in the ASGI server and is logged with a traceback; it is easy to miss but not swallowed.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-debug-background-4',
          kind: 'open',
          bridge: 'So when is BackgroundTasks the wrong tool?',
          interviewer: 'Compare BackgroundTasks with a real queue like Celery, ARQ, Dramatiq or SQS, and tell me what you would use for the welcome email.',
          modelAnswer:
            "`BackgroundTasks` runs a function in the same process after the response is sent. It is great for small fire-and-forget work where losing a task is acceptable, such as a cache warm or an audit ping. But it has no persistence, retries, scheduling, backpressure or visibility. If the process restarts during a deploy, the task is gone, and a slow task still uses that worker's loop or threadpool.\n\nA real queue gives durability, retries with backoff, rate limiting, dead-letter handling, separate scaling of workers and metrics on depth and failures. The cost is more infrastructure and a requirement that tasks be idempotent, because delivery is typically at-least-once.\n\nFor a welcome email I want it to survive deploys and retry on provider outages, so I would enqueue a job, ideally written in the same DB transaction as the user via an outbox so a rolled-back signup never sends mail. I'd measure queue depth, job age and failure rate, and alert on those.",
          keyPoints: [
            'BackgroundTasks is in-process, non-durable, no retries',
            'Queues add durability, retries, scaling and visibility',
            'Idempotency needed for at-least-once delivery',
            'Outbox pattern ties the job to the transaction',
            'Monitor queue depth, age and failures',
          ],
          code: {
            lang: 'python',
            source:
              'from arq.connections import ArqRedis\n\n\n@app.post("/signup", status_code=201)\nasync def signup(body: SignupIn, queue: Annotated[ArqRedis, Depends(get_queue)]):\n    user = await create_user(body)\n    await queue.enqueue_job("send_welcome_email", user.id)\n    return {"id": user.id}',
          },
        },
      ],
      takeaway:
        'Use the injected BackgroundTasks and pass the callable, not its result; it has no retries or durability, so anything that must happen belongs in a real queue.',
    },

    // ───────────────────────── 12. Lifespan and testing ─────────────────────────
    {
      id: 'fa-lifespan-testing',
      title: 'Debug: lifespan startup failures and testing the app',
      level: 'core',
      setup: 'A new container exits right after boot, and later the unit tests disagree with production about startup state.',
      steps: [
        {
          id: 'fa-lifespan-testing-1',
          kind: 'mcq',
          interviewer: 'The container restarts in a loop with this log. What does it mean?',
          code: {
            lang: 'text',
            source:
              'INFO:     Waiting for application startup.\nERROR:    Traceback (most recent call last):\n  ...\n  File "app/main.py", line 18, in lifespan\n    app.state.pool = await asyncpg.create_pool(settings.database_url)\nConnectionRefusedError: [Errno 111] Connect call failed (\'127.0.0.1\', 5432)\nERROR:    Application startup failed. Exiting.',
          },
          options: [
            {
              text: 'The lifespan startup code raised, so the app refuses to serve. The DB at 127.0.0.1 is unreachable, and in Docker that address is the container itself.',
              why: 'Correct. Failing startup is intentional fail-fast behaviour. In a container, localhost is not the database host; the compose service name usually is.',
            },
            {
              text: 'Uvicorn cannot import the app module.',
              why: 'An import error would show before "Waiting for application startup", and would name the missing module.',
            },
            {
              text: 'The health check is too strict, so loosen it.',
              why: 'The process exits by itself because startup failed. A health check is not involved yet.',
            },
            {
              text: 'The asyncpg pool is too large and needs a smaller max size.',
              why: 'Pool size is not the issue. The error is that the TCP connection was refused.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'fa-lifespan-testing-2',
          kind: 'code-bug',
          bridge: 'Fixed the host. Now a different service starts but its first request returns 500.',
          interviewer: "The traceback says AttributeError: 'State' object has no attribute 'http'. Which line is the root cause?",
          code: {
            lang: 'python',
            source:
              '@asynccontextmanager\nasync def lifespan(app: FastAPI):\n    app.state.http = httpx.AsyncClient()\n    yield\n    await app.state.http.aclose()\n\napp = FastAPI()\n\n@app.get("/ping")\nasync def ping(request: Request):\n    r = await request.app.state.http.get("https://example.com")\n    return {"status": r.status_code}',
          },
          bugLines: [7],
          explanation:
            'The lifespan function is defined but never passed to the app, so startup code never runs and app.state.http is never set. Create the app with FastAPI(lifespan=lifespan). This is also the modern replacement for the deprecated on_event startup and shutdown hooks.',
          fixedSource: 'app = FastAPI(lifespan=lifespan)',
        },
        {
          id: 'fa-lifespan-testing-3',
          kind: 'code-fill',
          bridge: 'Now the tests. They fail with the same AttributeError.',
          interviewer: 'Fill in the blanks so the test runs the startup code.',
          lang: 'python',
          template:
            'app = FastAPI(___=lifespan)\n\ndef test_ping():\n    with ___(app) as client:\n        assert client.get("/ping").status_code == 200',
          blanks: [['lifespan'], ['TestClient']],
          explanation:
            'Starlette TestClient only runs lifespan startup and shutdown when used as a context manager. Calling TestClient(app).get(...) without with skips them, which explains tests that disagree with production.',
        },
        {
          id: 'fa-lifespan-testing-4',
          kind: 'open',
          bridge: 'Good. Now give me your whole testing approach.',
          interviewer:
            'How do you structure tests for a FastAPI app with TestClient or httpx and pytest, including async tests, the database and the lifespan gotchas?',
          modelAnswer:
            "For most endpoint tests I use `TestClient` in a `with` block inside a fixture, so lifespan runs and shutdown cleans up. It is built on httpx and runs the async app for me, so tests stay plain sync pytest functions.\n\nWhen the test itself must be async, for example to await other things, I use `httpx.AsyncClient` with `ASGITransport(app=app)`. That transport does not run lifespan events, so if the app needs startup state I either use a lifespan manager helper or initialise the state in the fixture.\n\nFor dependencies I use `app.dependency_overrides` for auth, clock and external services, cleared in teardown. For the DB I prefer a real database, with each test in a transaction that rolls back, over mocks, because mocks hide query bugs. I keep a few tests of the whole path including 422 and 401 cases.\n\nI would also check `loc` in validation errors and assert exact response keys, because those are the regressions that actually reach users.",
          keyPoints: [
            'TestClient inside with so lifespan runs',
            'AsyncClient with ASGITransport for async tests, no lifespan by default',
            'dependency_overrides cleared in teardown',
            'Real DB with transaction rollback per test',
            'Assert status, loc and exact response keys',
          ],
          code: {
            lang: 'python',
            source:
              'import pytest\nfrom fastapi.testclient import TestClient\n\n\n@pytest.fixture\ndef client():\n    app.dependency_overrides[get_current_user] = lambda: User(id=1, email="t@example.com")\n    with TestClient(app) as c:\n        yield c\n    app.dependency_overrides.clear()\n\n\ndef test_requires_body(client):\n    resp = client.post("/items", json={})\n    assert resp.status_code == 422\n    assert resp.json()["detail"][0]["loc"] == ["body", "name"]',
          },
        },
      ],
      takeaway:
        'Pass lifespan to FastAPI(), fail fast on bad startup config, and use TestClient as a context manager so tests run the same startup code as production.',
    },

    // ───────────────────────── 13. Routing debug, layout, OpenAPI ─────────────────────────
    {
      id: 'fa-debug-routing',
      title: 'Debug: 404, 405, redirects, and project layout',
      level: 'core',
      setup:
        'A new service is split into routers. After the split, some calls return 404, some 405, and one POST gets mysteriously redirected.',
      steps: [
        {
          id: 'fa-debug-routing-1',
          kind: 'mcq',
          interviewer: 'The client reports its POST never creates anything. Here is curl -v. What is happening?',
          code: {
            lang: 'text',
            source:
              "$ curl -v -X POST http://localhost:8000/items -H 'Content-Type: application/json' -d '{\"name\":\"pen\"}'\n> POST /items HTTP/1.1\n< HTTP/1.1 307 Temporary Redirect\n< location: http://localhost:8000/items/",
          },
          options: [
            {
              text: 'The route is declared as /items/ and FastAPI redirects the slashless URL to it. Some clients drop the body or authorization header on redirect, and behind a proxy the location can have the wrong scheme or host.',
              why: 'Correct. redirect_slashes sends a 307 to the declared form. Pick one canonical form and use it everywhere, and configure proxy headers so redirects use the public scheme and host.',
            },
            {
              text: 'The server is overloaded and is shedding load.',
              why: 'Load shedding returns 429 or 503. A 307 with a location header is a routing redirect.',
            },
            {
              text: 'A 307 means the endpoint was permanently removed.',
              why: 'Permanent moves are 301 or 308. 307 is a temporary redirect that preserves method and body.',
            },
            {
              text: 'CORS preflight is failing.',
              why: 'This request is from curl and there is no OPTIONS exchange. The response is a plain redirect.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'fa-debug-routing-2',
          kind: 'mcq',
          bridge: 'Good. Another report.',
          interviewer: 'GET /items returns 405 with the header allow: POST. What does it tell you?',
          options: [
            {
              text: 'The path does not exist.',
              why: 'A nonexistent path returns 404. A 405 means a route for this path was found.',
            },
            {
              text: 'The path matches a route, but not for the GET method. Only POST is declared there, so add or fix the GET route.',
              why: 'Correct. 405 Method Not Allowed with an allow header lists the methods that the matched path supports.',
            },
            {
              text: 'The client needs a valid token.',
              why: 'Authentication failures return 401 or 403, not 405.',
            },
            {
              text: 'The router is not included in the app.',
              why: 'If the router were not included, the path would be unknown and the result would be 404.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-debug-routing-3',
          kind: 'code-bug',
          bridge: 'Now the 404: GET /api/v1/items returns Not Found after the router split.',
          interviewer: 'Which line explains it?',
          code: {
            lang: 'python',
            source:
              'from fastapi import APIRouter, FastAPI\n\napp = FastAPI()\nrouter = APIRouter(prefix="/api/v1", tags=["items"])\n\n@router.get("/items")\nasync def list_items():\n    return []\n\napp.include_router(router, prefix="/api/v1")',
          },
          bugLines: [10],
          explanation:
            'The prefix is applied twice, once on the APIRouter and again in include_router, so the route is served at /api/v1/api/v1/items. Declare the prefix in one place only.',
          fixedSource: 'app.include_router(router)',
        },
        {
          id: 'fa-debug-routing-4',
          kind: 'open',
          bridge: 'Good. How do you inspect routes, and how do you lay out a service so this is rare?',
          interviewer:
            'How do you find out what routes the app really serves, how do you organise routers in a project, and how do you customise the OpenAPI docs?',
          modelAnswer:
            "To see what the app really serves, I open `/openapi.json` or `/docs`, or print `[(r.path, r.methods) for r in app.routes]` in a shell. The uvicorn access log and `curl -v` show which path and method actually arrived. Reading the real route table beats guessing from the code.\n\nFor layout I use one `APIRouter` per domain, in modules like `app/users/router.py`, each with its own prefix, tags and shared `dependencies=[Depends(...)]`, such as auth for the whole router. `main.py` just creates the app and includes routers. I set the prefix in one place only, and I pick a single trailing-slash convention.\n\nFor docs, I set a title, version and description, give routes `summary` and `tags`, use `responses=` to document error shapes, and use `include_in_schema=False` for internal routes. In production I often disable `/docs` with `docs_url=None` or protect it. If I generate client code, I set stable operation ids with `generate_unique_id_function`.",
          keyPoints: [
            '/openapi.json, /docs or app.routes show the real route table',
            'One APIRouter per domain with prefix, tags and dependencies',
            'Set the prefix in exactly one place',
            'include_in_schema and docs_url control exposure',
            'Stable operation ids for client generation',
          ],
          code: {
            lang: 'python',
            source:
              'from fastapi import APIRouter, Depends, FastAPI\n\nusers_router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_auth)])\n\n\napp = FastAPI(title="Orders API", version="1.4.0", docs_url=None)\napp.include_router(users_router, prefix="/api/v1")',
          },
        },
      ],
      takeaway:
        '404 means no path matched, 405 means the path matched but not the method, a 307 is slash redirection; set router prefixes once and read the real route table from /openapi.json.',
    },

    // ───────────────────────── 14. SQLAlchemy sessions ─────────────────────────
    {
      id: 'fa-sqlalchemy-pool',
      title: 'Debug: DB session leaks and too many connections',
      level: 'deep',
      setup:
        'Under load the API starts timing out and Postgres complains about connections. You own the SQLAlchemy 2.0 integration.',
      steps: [
        {
          id: 'fa-sqlalchemy-pool-1',
          kind: 'mcq',
          interviewer: 'These two errors appear together under load. What is your first move?',
          code: {
            lang: 'text',
            source:
              'sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached, connection timed out, timeout 30.00\n...\nFATAL: sorry, too many clients already',
          },
          options: [
            {
              text: 'Raise pool_size and max_overflow until the errors stop.',
              why: 'If sessions are leaking, a bigger pool only delays the failure and moves it onto Postgres max_connections.',
            },
            {
              text: 'Query pg_stat_activity to see how many connections exist and their state, such as idle in transaction, then find who holds them.',
              why: 'Correct. The state and age of connections distinguishes a leak or slow transactions from simply having too few connections.',
            },
            {
              text: 'Restart the API on a schedule.',
              why: 'That hides the leak and causes brief outages without finding the cause.',
            },
            {
              text: 'Increase the pool timeout to 120 seconds.',
              why: 'Waiting longer makes requests hang longer and does not release any connection.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-sqlalchemy-pool-2',
          kind: 'open',
          bridge: 'Good. First, show me the healthy baseline.',
          interviewer: 'How do you wire SQLAlchemy 2.0 async sessions into FastAPI, and how do you size the pool?',
          modelAnswer:
            "I create one async engine at import or in lifespan, an `async_sessionmaker` bound to it, and a yield dependency that opens a session per request with `async with`, so the session is always closed and its connection returns to the pool. I set `expire_on_commit=False`, because after a commit the default expires attributes and a later lazy load in async code fails.\n\nI enable `pool_pre_ping` to drop dead connections after a database restart. Sizing is a multiplication: workers times (`pool_size` plus `max_overflow`) must stay well under Postgres `max_connections`, leaving headroom for migrations and other services. With 4 workers and a pool of 5 plus 5 overflow, that is up to 40 connections for one service. If many instances need more, I put PgBouncer in front.\n\nI keep transactions short, with no external HTTP calls while holding a session, and I set `idle_in_transaction_session_timeout` on the server so a stuck request cannot hold locks forever.",
          keyPoints: [
            'One engine, one sessionmaker, one session per request via yield',
            'expire_on_commit=False for async',
            'pool_pre_ping for stale connections',
            'workers x (pool_size + max_overflow) below max_connections',
            'PgBouncer and short transactions',
          ],
          code: {
            lang: 'python',
            source:
              'from collections.abc import AsyncIterator\n\nfrom sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine\n\nengine = create_async_engine(settings.database_url, pool_size=5, max_overflow=5, pool_pre_ping=True)\nSessionLocal = async_sessionmaker(engine, expire_on_commit=False)\n\n\nasync def get_db() -> AsyncIterator[AsyncSession]:\n    async with SessionLocal() as session:\n        yield session',
          },
        },
        {
          id: 'fa-sqlalchemy-pool-3',
          kind: 'code-bug',
          bridge: 'Now the legacy sync service that leaks.',
          interviewer: 'Which line leaks connections?',
          code: {
            lang: 'python',
            source:
              'def get_db():\n    db = SessionLocal()\n    yield db',
          },
          bugLines: [3],
          explanation:
            'There is no cleanup after the yield, so the session is never explicitly closed and its connection returns to the pool only when the session object is garbage collected. Any lingering reference, such as a traceback or a background task, keeps the connection checked out. Wrap it in try/finally with db.close(), or use with SessionLocal() as db.',
          fixedSource:
            'def get_db():\n    db = SessionLocal()\n    try:\n        yield db\n    finally:\n        db.close()',
        },
        {
          id: 'fa-sqlalchemy-pool-4',
          kind: 'mcq',
          bridge: 'Fixed. After moving to async you get a new error.',
          interviewer: 'What does this raise?',
          code: {
            lang: 'python',
            source:
              'result = await db.execute(select(User).where(User.id == 1))\nuser = result.scalar_one()\nprint(len(user.orders))',
          },
          options: [
            {
              text: 'An empty list, because the relationship has not loaded.',
              why: 'An unloaded relationship is not silently empty. Accessing it triggers a lazy load.',
            },
            {
              text: 'sqlalchemy.exc.MissingGreenlet, because the lazy load tries to do I/O outside an awaited call.',
              why: 'Correct. Implicit lazy loading cannot await inside an attribute access in AsyncSession. Eager load with selectinload or joinedload, or await db.refresh with the attribute names.',
            },
            {
              text: 'None.',
              why: 'len(None) would be a TypeError, and SQLAlchemy does not return None for an unloaded collection.',
            },
            {
              text: 'It works, because async sessions load relationships automatically.',
              why: 'Async sessions do not make lazy loading work implicitly, which is why eager loading options exist.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-sqlalchemy-pool-5',
          kind: 'open',
          bridge: 'Good. Last: how do you stop this class of incident?',
          interviewer: 'What monitoring and tests would you add so a connection leak shows up before the outage?',
          modelAnswer:
            "I export pool metrics: connections checked out, overflow in use and time waiting for a connection. A graph that climbs and never returns to baseline between requests is a leak, and an alert on sustained high checked-out count or on `QueuePool limit` errors gives early warning. On the database side I watch active connections and how many are `idle in transaction`.\n\nFor tests, I write one that fires a few hundred requests against a tiny pool, say size 2, with a test database, and asserts every request succeeds and the checked-out count returns to zero. A leak fails that test quickly because the pool is so small. I also add the database-side `idle_in_transaction_session_timeout` and `statement_timeout`, so a bug degrades into errors for one request rather than into a stuck pool.\n\nAt design level I ban hand-created sessions in route code: sessions come only from the dependency, and any background job opens its own short-lived session rather than reusing the request's.",
          keyPoints: [
            'Pool metrics: checked out, overflow, wait time',
            'Alert on idle in transaction and pool timeouts',
            'Tiny-pool load test asserting return to zero',
            'Server-side timeouts bound the damage',
            'Sessions only via the dependency',
          ],
          code: {
            lang: 'sql',
            caption: 'Who is holding connections, grouped by state.',
            source:
              'SELECT state, count(*) AS connections, max(now() - state_change) AS oldest\nFROM pg_stat_activity\nWHERE datname = current_database()\nGROUP BY state\nORDER BY connections DESC;',
          },
        },
      ],
      takeaway:
        'One session per request through a yield dependency with guaranteed cleanup, pool sizing as workers times pool size under max_connections, and eager loading in async code.',
    },

    // ───────────────────────── 15. Files, streaming, WebSockets ─────────────────────────
    {
      id: 'fa-files-ws',
      title: 'File uploads, streaming responses and WebSockets',
      level: 'core',
      setup: 'The interviewer moves to the less common endpoint types you still meet in real products.',
      steps: [
        {
          id: 'fa-files-ws-1',
          kind: 'open',
          interviewer:
            'You need to accept avatar uploads. Compare UploadFile with bytes, and tell me what you validate and how you protect the server.',
          modelAnswer:
            "`bytes = File()` reads the whole upload into memory, so a large file costs that much RAM. `UploadFile` wraps a spooled temporary file: small uploads stay in memory, big ones spill to disk, and I read it in chunks with `await file.read(size)`. It also gives me `filename` and `content_type`. File and form handling needs the `python-multipart` package installed, and without it FastAPI raises an error at startup.\n\nValidation: I never trust the filename or the declared `content_type`, since both come from the client. I check the real type by sniffing magic bytes or decoding with an image library, and I generate my own storage name instead of using the client's, to avoid path traversal and overwrites. I enforce a size limit while reading chunks, and also at the proxy, for example nginx `client_max_body_size`, because the app only sees the request after the proxy has accepted the body.\n\nFor big files I stream to object storage rather than the app disk, ideally with a presigned upload so the bytes never pass through my service.",
          keyPoints: [
            'bytes loads all in memory, UploadFile spools and streams',
            'python-multipart is required',
            'Do not trust filename or content_type; sniff the content',
            'Enforce size limits in chunks and at the proxy',
            'Presigned uploads to object storage for large files',
          ],
          code: {
            lang: 'python',
            source:
              'MAX_BYTES = 10 * 1024 * 1024\nSIGNATURES = (b"\\x89PNG\\r\\n\\x1a\\n", b"\\xff\\xd8\\xff")\n\n\n@app.post("/avatars")\nasync def upload_avatar(file: UploadFile):\n    head = await file.read(16)\n    if not head.startswith(SIGNATURES):\n        raise HTTPException(status_code=415, detail="PNG or JPEG only")\n    size = len(head)\n    with open(f"/data/{uuid4().hex}", "wb") as out:\n        out.write(head)\n        while chunk := await file.read(64 * 1024):\n            size += len(chunk)\n            if size > MAX_BYTES:\n                raise HTTPException(status_code=413, detail="File too large")\n            out.write(chunk)\n    return {"bytes": size}',
          },
        },
        {
          id: 'fa-files-ws-2',
          kind: 'code-fill',
          bridge: 'Now the download side.',
          interviewer: 'Fill in the response classes for a generated stream and a file download.',
          lang: 'python',
          template:
            'async def numbers():\n    for i in range(3):\n        yield f"{i},"\n        await asyncio.sleep(0)\n\n@app.get("/stream")\nasync def stream():\n    return ___(numbers(), media_type="text/plain")\n\n@app.get("/report.pdf")\nasync def report():\n    return ___("/data/report.pdf", media_type="application/pdf")',
          blanks: [['StreamingResponse'], ['FileResponse']],
          explanation:
            'StreamingResponse takes a sync or async generator and sends chunks as they are produced, which keeps memory flat for large or incremental output. FileResponse streams a file from disk and sets headers like content-length for you.',
        },
        {
          id: 'fa-files-ws-3',
          kind: 'code-bug',
          bridge: 'Good. Now WebSockets. A teammate says the echo endpoint fails on connect.',
          interviewer: 'Which line fails, and why?',
          code: {
            lang: 'python',
            source:
              '@app.websocket("/ws")\nasync def ws_endpoint(websocket: WebSocket):\n    while True:\n        msg = await websocket.receive_text()\n        await websocket.send_text(f"echo: {msg}")',
          },
          bugLines: [4],
          explanation:
            'The handshake must be accepted with await websocket.accept() before receiving or sending. Without it, receive_text raises a RuntimeError saying accept is needed and the client sees the connection rejected. The loop should also catch WebSocketDisconnect so a normal client close does not log as an error.',
          fixedSource:
            '@app.websocket("/ws")\nasync def ws_endpoint(websocket: WebSocket):\n    await websocket.accept()\n    try:\n        while True:\n            msg = await websocket.receive_text()\n            await websocket.send_text(f"echo: {msg}")\n    except WebSocketDisconnect:\n        pass',
        },
        {
          id: 'fa-files-ws-4',
          kind: 'oneword',
          bridge: 'Last one.',
          interviewer: 'Which exception does Starlette raise inside a WebSocket handler when the client closes the connection?',
          accepted: ['WebSocketDisconnect', 'websocket disconnect'],
          explanation:
            'WebSocketDisconnect is raised from receive calls when the client disconnects. Catch it to clean up, for example removing the socket from a connection manager that broadcasts to other clients.',
        },
      ],
      takeaway:
        'Prefer UploadFile read in chunks with limits at the app and the proxy, stream large responses, and always accept a WebSocket and handle WebSocketDisconnect.',
    },

    // ───────────────────────── 17. Middleware and request ids ─────────────────────────
    {
      id: 'fa-middleware',
      title: 'Middleware: pure ASGI vs BaseHTTPMiddleware and request ids',
      level: 'deep',
      setup:
        'Support cannot trace a failing request through the logs. You are asked to add a request id to every log line and response header without slowing the API down.',
      steps: [
        {
          id: 'fa-middleware-1',
          kind: 'open',
          interviewer:
            'How would you attach a request id to every log line and response? Compare @app.middleware("http") with a pure ASGI middleware, and tell me which you would ship.',
          modelAnswer:
            "I'd store the id in a `ContextVar` so every log call in that request can read it through a logging filter, and echo it back in an `x-request-id` response header. If the caller already sent one from the gateway, I reuse it so traces line up across services.\n\n`@app.middleware(\"http\")` is the quick route, but it is built on `BaseHTTPMiddleware`. That runs the downstream app in a separate task and wraps the response in a stream, which adds overhead and, per the Starlette docs, stops `ContextVar` changes made in the endpoint from propagating back up to the middleware. Setting the id before `call_next` still works for logging inside the request, which is the case I need, but anything that wants to read values set by the endpoint afterwards sees the default.\n\nFor a service I'd ship a small pure ASGI class: it checks `scope[\"type\"]`, sets the contextvar, wraps `send` to add the header on `http.response.start`, and calls the next app. It is a few more lines but has no extra task, no buffering and no contextvar surprises. I'd also reset the contextvar token in a `finally`, and add a logging filter that copies the id onto every record.",
          keyPoints: [
            'ContextVar holds the id; a logging filter stamps every record',
            'Reuse an incoming id from the gateway, otherwise generate one',
            '@app.middleware("http") is BaseHTTPMiddleware: extra task and no upward contextvar propagation',
            'Pure ASGI: check scope type, wrap send, call the app',
            'Reset the token in finally',
          ],
          code: {
            lang: 'python',
            source:
              'from contextvars import ContextVar\nfrom uuid import uuid4\n\nfrom starlette.datastructures import MutableHeaders\n\nrequest_id_var: ContextVar[str] = ContextVar("request_id", default="-")\n\n\nclass RequestIdMiddleware:\n    def __init__(self, app):\n        self.app = app\n\n    async def __call__(self, scope, receive, send):\n        if scope["type"] != "http":\n            await self.app(scope, receive, send)\n            return\n        incoming = dict(scope["headers"]).get(b"x-request-id")\n        request_id = incoming.decode() if incoming else uuid4().hex\n        token = request_id_var.set(request_id)\n\n        async def send_with_id(message):\n            if message["type"] == "http.response.start":\n                MutableHeaders(scope=message)["x-request-id"] = request_id\n            await send(message)\n\n        try:\n            await self.app(scope, receive, send_with_id)\n        finally:\n            request_id_var.reset(token)',
          },
        },
        {
          id: 'fa-middleware-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the contextvar limitation you mentioned with a concrete case.',
          interviewer: 'What does the middleware print for a request to /me?',
          code: {
            lang: 'python',
            source:
              'current_user: ContextVar[str] = ContextVar("current_user", default="anon")\n\n@app.middleware("http")\nasync def log_user(request: Request, call_next):\n    response = await call_next(request)\n    print(current_user.get())\n    return response\n\n@app.get("/me")\nasync def me():\n    current_user.set("ada")\n    return {"ok": True}',
          },
          options: [
            {
              text: 'ada',
              why: 'This is what a pure ASGI middleware would see. BaseHTTPMiddleware runs the endpoint in a separate task with its own copy of the context, so the set() never reaches the middleware.',
            },
            {
              text: 'anon',
              why: 'Correct. The Starlette docs call this out as a known limitation: contextvar changes made downstream do not propagate up through BaseHTTPMiddleware, so the middleware reads the default.',
            },
            {
              text: 'A LookupError, because the variable was never set in this task',
              why: 'The variable was declared with default="anon", so get() returns the default instead of raising LookupError.',
            },
            {
              text: 'Nothing, because print runs before the endpoint',
              why: 'The print is after await call_next, so the endpoint has already run by then.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-middleware-3',
          kind: 'code-bug',
          bridge: 'Right. Now a pure ASGI version a colleague wrote. The service now fails at boot under uvicorn.',
          interviewer: 'The log ends with "Application startup failed" and KeyError: \'headers\'. Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'from contextvars import ContextVar\nfrom uuid import uuid4\n\nrequest_id_var: ContextVar[str] = ContextVar("request_id", default="-")\n\n\nclass RequestIdMiddleware:\n    def __init__(self, app):\n        self.app = app\n\n    async def __call__(self, scope, receive, send):\n        incoming = dict(scope["headers"]).get(b"x-request-id")\n        request_id_var.set(incoming.decode() if incoming else uuid4().hex)\n        await self.app(scope, receive, send)',
          },
          bugLines: [11],
          explanation:
            'ASGI middleware sees every scope type, including the lifespan scope uvicorn sends at startup, and that scope has no headers. Reading scope["headers"] unconditionally raises KeyError during startup, so the app never boots. Guard with if scope["type"] != "http": pass it straight through (and handle "websocket" separately if you need ids there).',
          fixedSource:
            'class RequestIdMiddleware:\n    def __init__(self, app):\n        self.app = app\n\n    async def __call__(self, scope, receive, send):\n        if scope["type"] != "http":\n            await self.app(scope, receive, send)\n            return\n        incoming = dict(scope["headers"]).get(b"x-request-id")\n        request_id_var.set(incoming.decode() if incoming else uuid4().hex)\n        await self.app(scope, receive, send)',
        },
        {
          id: 'fa-middleware-4',
          kind: 'code-fill',
          bridge: 'Good. Last piece: adding the response header safely.',
          interviewer: 'Fill in the blank so the header is added to the response start message.',
          lang: 'python',
          template:
            'async def send_with_id(message):\n    if message["type"] == "http.response.start":\n        headers = MutableHeaders(scope=___)\n        headers["x-request-id"] = request_id\n    await send(message)',
          blanks: [['message']],
          explanation:
            'MutableHeaders(scope=message) wraps the header list inside the http.response.start message, so appending to it changes what goes on the wire. Headers can only be added on that first message; by the time body chunks are sent it is too late.',
        },
      ],
      takeaway:
        'Use a pure ASGI middleware with a ContextVar for request ids, pass non-http scopes straight through, and remember BaseHTTPMiddleware swallows contextvar changes made downstream.',
    },

    // ───────────────────────── 16. Running, settings, Docker ─────────────────────────
    {
      id: 'fa-debug-run-env',
      title: 'Debug: works locally, fails in Docker or under gunicorn',
      level: 'deep',
      setup:
        'The service runs fine on your laptop with uvicorn --reload. In the container it either crashes at boot or workers keep dying.',
      steps: [
        {
          id: 'fa-debug-run-env-1',
          kind: 'open',
          interviewer:
            'The container crashes at boot with the error below. Walk me through how you would find the cause, including how pydantic-settings maps environment variables.',
          code: {
            lang: 'text',
            source:
              'pydantic_core._pydantic_core.ValidationError: 1 validation error for Settings\ndatabase_url\n  Field required [type=missing, input_value={}, input_type=dict]',
          },
          modelAnswer:
            "The error says `Settings` was built with no value for `database_url`, so the variable did not reach the process. The mapping is mechanical: the field name matched case-insensitively against environment variables, with `env_prefix` prepended. If the class sets `env_prefix` to `APP_`, then the process needs `APP_DATABASE_URL`, and a plain `DATABASE_URL` from my laptop's shell would not match.\n\nI check the container's actual environment: `docker compose exec api env | grep -i database`, and `docker compose config` to see what compose resolved. I check that compose has `environment:` or `env_file:` set, because a `.env` file next to `Settings` is typically excluded by `.dockerignore` or never copied into the image, and I would not bake secrets into the image anyway.\n\nTo isolate the app from Docker I run `python -c 'from app.config import Settings; print(Settings())'` inside the container. Then I make configuration fail fast at startup, which this did, and keep an `.env.example` listing every required variable.",
          keyPoints: [
            'Field name maps to env var, case-insensitive, plus env_prefix',
            'Inspect the real container env and the resolved compose config',
            '.env files are often not in the image (dockerignore) and should not be baked in',
            'Reproduce Settings() directly inside the container',
            'Fail fast and document variables in .env.example',
          ],
          hint: 'The prefix changes the variable name.',
        },
        {
          id: 'fa-debug-run-env-2',
          kind: 'code-bug',
          bridge: 'You fixed the name. Now the app starts but every request fails with connection refused to the database.',
          interviewer: 'Which line?',
          code: {
            lang: 'yaml',
            source:
              'services:\n  api:\n    build: .\n    environment:\n      APP_DATABASE_URL: postgresql+asyncpg://app:app@localhost:5432/app\n  db:\n    image: postgres:16',
          },
          bugLines: [5],
          explanation:
            'Inside the api container, localhost is the container itself, not the Postgres container. Containers on the compose network reach each other by service name, so the host should be db.',
          fixedSource:
            'services:\n  api:\n    build: .\n    environment:\n      APP_DATABASE_URL: postgresql+asyncpg://app:app@db:5432/app\n  db:\n    image: postgres:16',
        },
        {
          id: 'fa-debug-run-env-3',
          kind: 'mcq',
          bridge: 'Now a precedence question, since .env and real variables disagree.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              '# .env contains: APP_DEBUG=true\n# container sets:  APP_DEBUG=false\n\nclass Settings(BaseSettings):\n    model_config = SettingsConfigDict(env_file=".env", env_prefix="APP_")\n    debug: bool = False\n\nprint(Settings().debug)',
          },
          options: [
            {
              text: 'True, because the .env file is read last and overrides.',
              why: 'The dotenv file is a lower-priority source than real environment variables, not higher.',
            },
            {
              text: 'False, because real environment variables take precedence over the .env file.',
              why: 'Correct. Initialisation arguments win, then environment variables, then the dotenv file, then secrets files, then defaults.',
            },
            {
              text: 'ValidationError, because the same variable is set twice.',
              why: 'Settings sources are layered by priority and conflicts are resolved silently, not reported as errors.',
            },
            {
              text: 'It depends on file timestamps.',
              why: 'Timestamps are irrelevant. The source order is fixed by pydantic-settings.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'fa-debug-run-env-4',
          kind: 'mcq',
          bridge: 'Good. Next stage: you moved to gunicorn with uvicorn workers and see this under load.',
          interviewer: 'What does this log mean, and what is the right fix?',
          code: {
            lang: 'text',
            source:
              '[2025-01-10 10:21:04 +0000] [9] [CRITICAL] WORKER TIMEOUT (pid:14)\n[2025-01-10 10:21:05 +0000] [9] [ERROR] Worker (pid:14) was sent SIGKILL! Perhaps out of memory?',
          },
          options: [
            {
              text: 'The master killed a worker that stopped responding to its heartbeat within the timeout, often because the event loop was blocked or startup hung. Find the blocking call; do not just raise --timeout.',
              why: 'Correct. The timeout is an unresponsiveness detector. Raising it hides a blocked loop and makes real hangs last longer.',
            },
            {
              text: 'The client closed the connection, so ignore it.',
              why: 'Client disconnects do not kill workers. This is the gunicorn master acting on its own timeout.',
            },
            {
              text: 'Gunicorn does not support async apps, so switch to uvicorn only.',
              why: 'Gunicorn supports ASGI through uvicorn worker classes, which is a common production setup.',
            },
            {
              text: 'Set --workers to 1 so only one process can be killed.',
              why: 'Fewer workers reduces capacity and does not address why a worker became unresponsive.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'fa-debug-run-env-5',
          kind: 'code-fill',
          bridge: 'Last, the commands. Production and development differ.',
          interviewer: 'Fill in the worker class for gunicorn and the dev-only flag for uvicorn.',
          lang: 'bash',
          template:
            'gunicorn app.main:app -k ___ -w 4 --timeout 60\n\nuvicorn app.main:app ___ --log-level debug',
          blanks: [
            ['uvicorn.workers.UvicornWorker', 'uvicorn_worker.UvicornWorker'],
            ['--reload'],
          ],
          explanation:
            'Gunicorn manages processes and the uvicorn worker class runs the ASGI app in each (newer setups use the separate uvicorn-worker package). --reload watches files and restarts for development only; inside Docker it needs a bind-mounted source directory, and on some hosts file events do not propagate so polling may be needed. --log-level debug adds protocol-level detail such as connection and lifespan events.',
        },
      ],
      takeaway:
        'Compare the process environment with the Settings field and prefix names, use service names instead of localhost in Docker, remember env beats .env, and treat a gunicorn WORKER TIMEOUT as a blocked or hung worker.',
    },
  ],
}
